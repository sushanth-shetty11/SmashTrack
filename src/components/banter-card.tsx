"use client";

import { Maximize2, Play, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Modal from "@/components/modal";
import {
  getBanterEnabled,
  getBanterSoundEnabled,
  setBanterSoundEnabled,
  subscribeBanter,
  subscribeBanterSound,
  type BanterPick,
  type MemeAsset,
} from "@/lib/memes";

const boostedVideos = new WeakSet<HTMLVideoElement>();
let sharedAudioCtx: AudioContext | null = null;

/**
 * Attaches a Web Audio GainNode + DynamicsCompressor once per <video> element
 * so the meme clip plays louder and punchier without clipping.
 * (Cannot override OS/hardware mute, but maximizes the media's own gain.)
 */
function attachAudioBoost(video: HTMLVideoElement, gainValue = 3) {
  if (typeof window === "undefined" || boostedVideos.has(video)) return;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume();
    }
    const source = sharedAudioCtx.createMediaElementSource(video);
    const gain = sharedAudioCtx.createGain();
    gain.gain.value = gainValue;
    const compressor = sharedAudioCtx.createDynamicsCompressor();
    compressor.threshold.value = -6;
    compressor.knee.value = 0;
    compressor.ratio.value = 20;
    compressor.attack.value = 0.003;
    source.connect(gain);
    gain.connect(compressor);
    compressor.connect(sharedAudioCtx.destination);
    boostedVideos.add(video);
  } catch {
    // Fallback to standard HTMLMediaElement volume=1 if Web Audio is unavailable.
  }
}

function MemeLightbox({
  pick,
  onClose,
}: {
  pick: BanterPick;
  onClose: () => void;
}) {
  const soundOn = useSyncExternalStore(subscribeBanterSound, getBanterSoundEnabled, () => true);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || pick.meme.kind !== "video") return;
    video.volume = 1;
    video.muted = !soundOn;
    if (soundOn) attachAudioBoost(video);
    void video.play().catch(() => {
      // If unmuted autoplay is blocked, user can tap play on controls.
    });
  }, [pick.meme.kind, soundOn]);

  return (
    <Modal className="banter-modal" labelledBy="banter-modal-title" onClose={onClose}>
      <div className="banter-modal-head">
        <div>
          <strong id="banter-modal-title">{pick.headline}</strong>
          <p>{pick.subline}</p>
        </div>
        <button aria-label="Close meme" className="banter-icon-btn" onClick={onClose} type="button">
          <X size={16} />
        </button>
      </div>
      <div className="banter-modal-media">
        {pick.meme.kind === "video" ? (
          <video
            controls
            playsInline
            poster={pick.meme.poster}
            preload="metadata"
            ref={videoRef}
            src={pick.meme.src}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img alt={pick.meme.alt} decoding="async" loading="eager" src={pick.meme.src} />
        )}
      </div>
    </Modal>
  );
}

/**
 * Compact horizontal banter strip for match results and settlement nudges.
 * Lazy-loads media only when mounted; plays video with boosted audio on user-triggered wins/losses.
 */
export function BanterStrip({
  pick,
  autoPlayVideo = false,
  onDismiss,
}: {
  pick: BanterPick;
  autoPlayVideo?: boolean;
  onDismiss?: () => void;
}) {
  const banterOn = useSyncExternalStore(subscribeBanter, getBanterEnabled, () => true);
  const soundOn = useSyncExternalStore(subscribeBanterSound, getBanterSoundEnabled, () => true);
  const [expanded, setExpanded] = useState(false);
  const [needsTapForSound, setNeedsTapForSound] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!banterOn || pick.meme.kind !== "video" || !autoPlayVideo) return;
    const video = videoRef.current;
    if (!video) return;

    video.currentTime = 0;
    video.volume = 1;
    video.muted = !soundOn;
    if (soundOn) attachAudioBoost(video);

    video.play()
      .then(() => {
        setIsPlaying(true);
        setNeedsTapForSound(false);
      })
      .catch(() => {
        // Browser blocked unmuted autoplay (e.g. reload without tap): play muted and offer 1-tap unmute.
        video.muted = true;
        setNeedsTapForSound(true);
        void video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      });
  }, [autoPlayVideo, banterOn, pick.meme.id, pick.meme.kind, soundOn]);

  if (!banterOn) return null;

  function playWithSound() {
    const video = videoRef.current;
    if (!video) return;
    setBanterSoundEnabled(true);
    setNeedsTapForSound(false);
    video.muted = false;
    video.volume = 1;
    attachAudioBoost(video);
    if (video.ended || video.paused) {
      if (video.ended) video.currentTime = 0;
      void video.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  }

  function toggleMute() {
    const next = !soundOn;
    setBanterSoundEnabled(next);
    setNeedsTapForSound(false);
    const video = videoRef.current;
    if (video) {
      video.muted = !next;
      video.volume = 1;
      if (next) attachAudioBoost(video);
    }
  }

  function replayVideo() {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    video.muted = !soundOn;
    video.volume = 1;
    if (soundOn) attachAudioBoost(video);
    void video.play().then(() => setIsPlaying(true)).catch(() => {});
  }

  return (
    <>
      <motion.aside
        animate={{ opacity: 1, y: 0 }}
        aria-label="Match banter"
        className={`banter-card tone-${pick.tone}`}
        initial={{ opacity: 0, y: 10 }}
        transition={{ delay: 0.15, duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="banter-card-head">
          <div className="banter-copy">
            <strong>{pick.headline}</strong>
            <p>{pick.subline}</p>
          </div>
          <div className="banter-actions">
            {pick.meme.kind === "video" && (
              <>
                <button
                  aria-label={soundOn ? "Mute meme video" : "Unmute meme video"}
                  className="banter-icon-btn"
                  onClick={toggleMute}
                  title={soundOn ? "Mute" : "Unmute"}
                  type="button"
                >
                  {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
                </button>
                <button
                  aria-label="Replay meme video"
                  className="banter-icon-btn"
                  onClick={replayVideo}
                  title="Replay"
                  type="button"
                >
                  <RotateCcw size={15} />
                </button>
              </>
            )}
            <button
              aria-label="Expand meme"
              className="banter-icon-btn"
              onClick={() => setExpanded(true)}
              title="Expand"
              type="button"
            >
              <Maximize2 size={15} />
            </button>
            {onDismiss && (
              <button
                aria-label="Dismiss banter"
                className="banter-icon-btn"
                onClick={onDismiss}
                title="Dismiss"
                type="button"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>

        <div className="banter-card-media">
          {pick.meme.kind === "video" ? (
            <>
              <video
                onEnded={() => setIsPlaying(false)}
                onPause={() => setIsPlaying(false)}
                onPlay={() => setIsPlaying(true)}
                playsInline
                poster={pick.meme.poster}
                preload="auto"
                ref={videoRef}
                src={pick.meme.src}
              />
              {!isPlaying && (
                <button
                  aria-label="Play reaction video"
                  className="banter-play-overlay"
                  onClick={replayVideo}
                  type="button"
                >
                  <Play fill="currentColor" size={26} />
                </button>
              )}
              {needsTapForSound && (
                <button className="banter-sound-pill floating" onClick={playWithSound} type="button">
                  <Volume2 size={13} />Tap for sound
                </button>
              )}
            </>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt={pick.meme.alt} decoding="async" loading="eager" src={pick.meme.src} />
          )}
        </div>
      </motion.aside>

      <AnimatePresence>
        {expanded && <MemeLightbox onClose={() => setExpanded(false)} pick={pick} />}
      </AnimatePresence>
    </>
  );
}

/**
 * Full-visibility inline meme card for Leaderboard sections (no tap required to see it).
 */
export function BanterBadge({
  pick,
  memeOverride,
}: {
  pick: BanterPick;
  memeOverride?: MemeAsset;
}) {
  const banterOn = useSyncExternalStore(subscribeBanter, getBanterEnabled, () => true);

  if (!banterOn) return null;
  const activePick = memeOverride ? { ...pick, meme: memeOverride } : pick;

  return (
    <div className="banter-inline-frame">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt={activePick.meme.alt} decoding="async" loading="eager" src={activePick.meme.src} />
    </div>
  );
}
