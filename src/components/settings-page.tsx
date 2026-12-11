"use client";

import { Check, Download, LogOut, Smartphone } from "lucide-react";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import type { AuthUser, GroupSummary } from "@/lib/workspace-types";

export default function SettingsPage({
  mode,
  playerCount,
  user,
  activeGroup,
  onSignOut,
}: {
  mode: "local" | "supabase";
  playerCount: number;
  user: AuthUser | null;
  activeGroup: GroupSummary | null;
  onSignOut: () => Promise<void>;
}) {
  const { canPromptInstall, isStandalone, isIos, triggerInstall } = usePwaInstall();

  const installCard = (
    <div className="notice-panel">
      <h2>INSTALL MOBILE APP</h2>
      <div className="setting-row">
        <div>
          <strong>Install SmashTrack on your phone</strong>
          <span>
            {isStandalone
              ? "Running in standalone app mode."
              : isIos
                ? "On iPhone/iPad Safari, tap Share and choose “Add to Home Screen”."
                : "Install to your Android home screen for full-screen courtside launch."}
          </span>
        </div>
        <div className="setting-controls">
          {isStandalone ? (
            <span className="setting-value"><Check size={14} /> Installed</span>
          ) : canPromptInstall ? (
            <button className="button button-primary" onClick={() => void triggerInstall()} type="button">
              <Download size={14} />Install app
            </button>
          ) : (
            <span className="setting-value"><Smartphone size={14} /> {isIos ? "Safari → Add to Home Screen" : "Browser menu → Install app"}</span>
          )}
        </div>
      </div>
    </div>
  );

  if (mode === "local") {
    return (
      <>
        <div className="page-heading">
          <div><p className="eyebrow">PREFERENCES & DATA</p><h1>SETTINGS</h1><p>Storage, app installation, and connection status.</p></div>
        </div>
        <div className="settings-stack">
          {installCard}
          <div className="notice-panel">
            <h2>DATA CONNECTION</h2>
            <div className="setting-row">
              <div><strong>Current mode</strong><span>Saved records are limited to this browser and device.</span></div>
              <div className="setting-value">Local development</div>
            </div>
            <div className="setting-row">
              <div><strong>Players stored here</strong><span>Roster data remains in browser storage after refresh.</span></div>
              <div className="setting-value">{playerCount}</div>
            </div>
            <div className="setting-row">
              <div>
                <strong>Shared database</strong>
                <span>Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> in <code>.env.local</code> and push the migrations in <code>supabase/migrations/</code> to enable cloud sync and login.</span>
              </div>
              <div className="setting-value">Not connected</div>
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">ACCOUNT & APP</p><h1>SETTINGS</h1><p>Manage your account and mobile installation.</p></div>
        <button className="button button-secondary" onClick={onSignOut} type="button">
          <LogOut size={14} />Sign out
        </button>
      </div>

      <div className="settings-stack">
        {installCard}

        <div className="notice-panel">
          <h2>ACCOUNT & WORKSPACE</h2>
          <div className="setting-row">
            <div><strong>Signed in as</strong><span>Authenticated via Supabase Auth</span></div>
            <div className="setting-value">{user?.email ?? "—"}</div>
          </div>
          <div className="setting-row">
            <div><strong>Workspace</strong><span>Your players, sessions, matches, and ledgers are synced to your account.</span></div>
            <div className="setting-value">{activeGroup?.name ?? "My SmashTrack"}</div>
          </div>
          <div className="setting-row">
            <div><strong>Players in roster</strong><span>Active and inactive players saved to your scorebook.</span></div>
            <div className="setting-value">{playerCount}</div>
          </div>
        </div>
      </div>
    </>
  );
}
