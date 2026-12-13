"use client";

import { BadgeCheck, Download, LogOut, Moon, Sparkles, Sun, Users, Vibrate, Volume2 } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTheme } from "@/components/theme-toggle";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import { getHapticsEnabled, haptic, setHapticsEnabled, subscribeHaptics } from "@/lib/haptics";
import {
  getBanterEnabled,
  getBanterSoundEnabled,
  setBanterEnabled,
  setBanterSoundEnabled,
  subscribeBanter,
  subscribeBanterSound,
} from "@/lib/memes";
import type { AuthUser, GroupSummary } from "@/lib/workspace-types";

function displayName(user: AuthUser | null): string {
  const local = user?.email?.split("@")[0] ?? "";
  const cleaned = local.replace(/[._-]+/g, " ").trim();
  return cleaned ? cleaned[0].toUpperCase() + cleaned.slice(1) : "Scorekeeper";
}

export default function SettingsPage({
  playerCount,
  user,
  activeGroup,
  onSignOut,
}: {
  playerCount: number;
  user: AuthUser | null;
  activeGroup: GroupSummary | null;
  onSignOut: () => Promise<void>;
}) {
  const { canPromptInstall, isStandalone, isIos, triggerInstall } = usePwaInstall();
  const { theme, setTheme } = useTheme();
  const hapticsOn = useSyncExternalStore(subscribeHaptics, getHapticsEnabled, () => true);
  const banterOn = useSyncExternalStore(subscribeBanter, getBanterEnabled, () => true);
  const banterSoundOn = useSyncExternalStore(subscribeBanterSound, getBanterSoundEnabled, () => true);
  const name = displayName(user);

  return (
    <div className="st">
      <h1 className="st-title">Settings</h1>

      <section aria-label="Your account" className="st-profile">
        <span aria-hidden="true" className="st-avatar">{name[0]}</span>
        <div className="st-profile-text">
          <strong>{name}</strong>
          <span>{user?.email ?? "Not signed in"}</span>
        </div>
      </section>

      <section aria-labelledby="st-prefs" className="st-card">
        <h2 id="st-prefs">Preferences</h2>

        <div className="st-row">
          <div className="st-row-text">
            <strong>Appearance</strong>
            <span>Light for daytime courts, dark for the evening.</span>
          </div>
          <div aria-label="Appearance" className="st-segment" role="group">
            <button aria-pressed={theme === "light"} onClick={() => setTheme("light")} type="button">
              <Sun aria-hidden="true" size={14} />Light
            </button>
            <button aria-pressed={theme === "dark"} onClick={() => setTheme("dark")} type="button">
              <Moon aria-hidden="true" size={14} />Dark
            </button>
          </div>
        </div>

        <div className="st-row">
          <div className="st-row-text">
            <strong><Vibrate aria-hidden="true" size={14} />Haptic feedback</strong>
            <span>A light tap you can feel on buttons and results.</span>
          </div>
          <button
            aria-checked={hapticsOn}
            aria-label="Haptic feedback"
            className="st-switch"
            data-haptic="off"
            onClick={() => {
              setHapticsEnabled(!hapticsOn);
              if (!hapticsOn) haptic("tap");
            }}
            role="switch"
            type="button"
          >
            <span aria-hidden="true" />
          </button>
        </div>

        <div className="st-row">
          <div className="st-row-text">
            <strong><Sparkles aria-hidden="true" size={14} />Banter &amp; memes</strong>
            <span>Kannada movie stickers and reaction clips on results.</span>
          </div>
          <button
            aria-checked={banterOn}
            aria-label="Banter and memes"
            className="st-switch"
            onClick={() => setBanterEnabled(!banterOn)}
            role="switch"
            type="button"
          >
            <span aria-hidden="true" />
          </button>
        </div>

        {banterOn && (
          <div className="st-row">
            <div className="st-row-text">
              <strong><Volume2 aria-hidden="true" size={14} />Meme video audio</strong>
              <span>Play reaction clips with boosted sound on match results.</span>
            </div>
            <button
              aria-checked={banterSoundOn}
              aria-label="Meme video audio"
              className="st-switch"
              onClick={() => setBanterSoundEnabled(!banterSoundOn)}
              role="switch"
              type="button"
            >
              <span aria-hidden="true" />
            </button>
          </div>
        )}
      </section>

      <section aria-labelledby="st-workspace" className="st-card">
        <h2 id="st-workspace">Workspace</h2>
        <div className="st-stats">
          <div>
            <span><BadgeCheck aria-hidden="true" size={14} />Name</span>
            <strong>{activeGroup?.name ?? "My SmashTrack"}</strong>
          </div>
          <div>
            <span><Users aria-hidden="true" size={14} />Players</span>
            <strong>{playerCount}</strong>
          </div>
        </div>
        <p className="st-note">Your players, sessions, matches and settlements sync to this account.</p>
      </section>

      <section aria-labelledby="st-install" className="st-card">
        <h2 id="st-install">Install on your phone</h2>
        <div className="st-row">
          <div className="st-row-text">
            <strong>{isStandalone ? "Installed" : "Add SmashTrack to your home screen"}</strong>
            <span>
              {isStandalone
                ? "You're running the full-screen app."
                : isIos
                  ? "In Safari, tap Share, then Add to Home Screen."
                  : "Launch full screen from your home screen, courtside."}
            </span>
          </div>
          {!isStandalone && canPromptInstall && (
            <button className="button button-primary st-action" onClick={() => void triggerInstall()} type="button">
              <Download size={14} />Install
            </button>
          )}
        </div>
      </section>

      <button className="st-signout" onClick={() => void onSignOut()} type="button">
        <LogOut aria-hidden="true" size={16} />Sign out
      </button>
    </div>
  );
}
