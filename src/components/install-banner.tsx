"use client";

import { Download, Share, SquarePlus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, useSyncExternalStore } from "react";
import { usePwaInstall } from "@/hooks/use-pwa-install";

const DISMISS_KEY = "smashtrack:install-dismissed";

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}
const subscribeNothing = () => () => {};

/**
 * One tap installs the app where the browser allows it (Android, desktop Chrome and Edge). iPhone Safari offers no
 * install button to web pages, so there it shows the two taps to make instead.
 */
export default function InstallBanner() {
  const { canPromptInstall, isStandalone, isIos, triggerInstall } = usePwaInstall();
  const dismissedBefore = useSyncExternalStore(subscribeNothing, readDismissed, () => true);
  const [dismissedNow, setDismissedNow] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  const visible = !isStandalone && !dismissedBefore && !dismissedNow && (canPromptInstall || isIos);

  function dismiss() {
    setDismissedNow(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // The banner just comes back next visit.
    }
  }

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.section
          animate={{ opacity: 1, height: "auto", marginBottom: 16 }}
          aria-label="Install SmashTrack"
          className="install-banner"
          exit={{ opacity: 0, height: 0, marginBottom: 0 }}
          initial={{ opacity: 0, height: 0, marginBottom: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="install-inner">
            <span aria-hidden="true" className="install-icon"><Download size={18} /></span>
            <div className="install-copy">
              <strong>Install SmashTrack</strong>
              <span>Full screen, one tap from your home screen.</span>
            </div>
            <button
              className="install-go"
              onClick={() => (canPromptInstall ? void triggerInstall() : setShowSteps((open) => !open))}
              type="button"
            >
              {canPromptInstall ? "Install" : showSteps ? "Hide" : "How"}
            </button>
            <button aria-label="Dismiss install suggestion" className="install-x" onClick={dismiss} type="button">
              <X size={16} />
            </button>
          </div>
          <AnimatePresence initial={false}>
            {showSteps && !canPromptInstall && (
              <motion.ol
                animate={{ opacity: 1, height: "auto" }}
                className="install-steps"
                exit={{ opacity: 0, height: 0 }}
                initial={{ opacity: 0, height: 0 }}
              >
                <li><Share aria-hidden="true" size={15} />Tap Share in Safari&apos;s toolbar</li>
                <li><SquarePlus aria-hidden="true" size={15} />Choose Add to Home Screen, then Add</li>
              </motion.ol>
            )}
          </AnimatePresence>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
