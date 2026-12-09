"use client";

import { Check, Copy, Download, LogOut, RefreshCw, Smartphone, Trash2, UsersRound } from "lucide-react";
import { useState } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import { usePwaInstall } from "@/hooks/use-pwa-install";
import type { ToastTone } from "@/hooks/use-toast";
import type { AuthUser, GroupMember, GroupRole, GroupSummary } from "@/lib/workspace-types";

export default function SettingsPage({
  mode,
  playerCount,
  user,
  groups,
  activeGroup,
  members,
  onSelectGroup,
  onOpenGroupSetup,
  onUpdateMemberRole,
  onRemoveMember,
  onRegenerateInviteCode,
  onSignOut,
  onNotify,
}: {
  mode: "local" | "supabase";
  playerCount: number;
  user: AuthUser | null;
  groups: GroupSummary[];
  activeGroup: GroupSummary | null;
  members: GroupMember[];
  onSelectGroup: (groupId: string) => Promise<void>;
  onOpenGroupSetup: () => void;
  onUpdateMemberRole: (userId: string, role: GroupRole) => Promise<boolean>;
  onRemoveMember: (userId: string) => Promise<boolean>;
  onRegenerateInviteCode: () => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onNotify: (message: string, tone?: ToastTone) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmState, setConfirmState] = useState<
    | { kind: "remove_member"; member: GroupMember }
    | { kind: "reset_invite" }
    | null
  >(null);
  const { canPromptInstall, isStandalone, isIos, triggerInstall } = usePwaInstall();

  async function copyInviteCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      onNotify("Invite code copied.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy to clipboard.");
    }
  }

  async function handleRoleChange(userId: string, role: GroupRole) {
    setError("");
    setBusy(true);
    const ok = await onUpdateMemberRole(userId, role);
    if (!ok) setError("Could not update that member's role.");
    else onNotify("Member role updated.");
    setBusy(false);
  }

  async function handleConfirmAction() {
    if (!confirmState) return;
    const action = confirmState;
    setConfirmState(null);
    setError("");
    setBusy(true);
    if (action.kind === "remove_member") {
      const ok = await onRemoveMember(action.member.userId);
      if (!ok) setError("Could not remove that member.");
      else onNotify(`Removed ${action.member.email}.`, "info");
    } else {
      const ok = await onRegenerateInviteCode();
      if (!ok) setError("Could not regenerate invite code.");
      else onNotify("Generated new invite code.");
    }
    setBusy(false);
  }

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
                <span>Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> in <code>.env.local</code> and push the migrations in <code>supabase/migrations/</code> to enable cloud sync and multi-user login.</span>
              </div>
              <div className="setting-value">Not connected</div>
            </div>
          </div>
        </div>
      </>
    );
  }

  const isOrganizer = activeGroup?.role === "organizer";

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">ACCOUNT & GROUP</p><h1>SETTINGS</h1><p>Manage your session, active group, members, and app install.</p></div>
        <button className="button button-secondary" onClick={onSignOut} type="button">
          <LogOut size={14} />Sign out
        </button>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="settings-stack">
        {installCard}

        <div className="notice-panel">
          <h2>ACCOUNT & ACTIVE GROUP</h2>
          <div className="setting-row">
            <div><strong>Signed in as</strong><span>Authenticated via Supabase Auth</span></div>
            <div className="setting-value">{user?.email ?? "—"}</div>
          </div>
          <div className="setting-row">
            <div><strong>Active group</strong><span>Switch between groups or create/join another one.</span></div>
            <div className="setting-controls">
              {groups.length > 1 ? (
                <select
                  aria-label="Active group"
                  className="setting-select"
                  onChange={(event) => onSelectGroup(event.target.value)}
                  value={activeGroup?.id ?? ""}
                >
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>{group.name} ({group.role})</option>
                  ))}
                </select>
              ) : (
                <span className="setting-value">{activeGroup?.name ?? "None"}</span>
              )}
              <button className="button button-secondary" onClick={onOpenGroupSetup} type="button">
                <UsersRound size={14} />New / join
              </button>
            </div>
          </div>
          <div className="setting-row">
            <div><strong>Your role</strong><span>Organizers and recorders can edit; viewers have read-only access.</span></div>
            <div className="setting-value setting-role">{activeGroup?.role ?? "—"}</div>
          </div>
          {activeGroup?.inviteCode && (
            <div className="setting-row">
              <div><strong>Group invite code</strong><span>Share this code so group members can join as viewers.</span></div>
              <div className="setting-controls">
                <code className="invite-code-pill">{activeGroup.inviteCode}</code>
                <button className="button button-secondary" onClick={() => copyInviteCode(activeGroup.inviteCode!)} type="button">
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? "Copied" : "Copy"}
                </button>
                {isOrganizer && (
                  <button
                    aria-label="Regenerate invite code"
                    className="icon-button"
                    disabled={busy}
                    onClick={() => setConfirmState({ kind: "reset_invite" })}
                    title="Regenerate invite code"
                    type="button"
                  >
                    <RefreshCw size={14} />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="notice-panel">
          <h2>GROUP MEMBERS ({members.length})</h2>
          <p>Organizers can promote recorders or organizers and remove members.</p>
          <div className="member-list">
            {members.map((member) => {
              const isSelf = member.userId === user?.id;
              return (
                <div className="setting-row" key={member.userId}>
                  <div>
                    <strong>{member.email}{isSelf ? " (you)" : ""}</strong>
                    <span>Joined {new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(member.createdAt))}</span>
                  </div>
                  <div className="setting-controls">
                    {isOrganizer ? (
                      <>
                        <select
                          aria-label={`Role for ${member.email}`}
                          className="setting-select"
                          disabled={busy}
                          onChange={(event) => handleRoleChange(member.userId, event.target.value as GroupRole)}
                          value={member.role}
                        >
                          <option value="organizer">Organizer</option>
                          <option value="recorder">Recorder</option>
                          <option value="viewer">Viewer</option>
                        </select>
                        {!isSelf && (
                          <button
                            aria-label={`Remove ${member.email}`}
                            className="icon-button delete-player-button"
                            disabled={busy}
                            onClick={() => setConfirmState({ kind: "remove_member", member })}
                            title="Remove member"
                            type="button"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="setting-value setting-role">{member.role}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <ConfirmDialog
        confirmLabel={confirmState?.kind === "reset_invite" ? "Reset code" : "Remove member"}
        description={
          confirmState?.kind === "reset_invite"
            ? "Generate a new invite code? The previous code will stop working immediately."
            : `Remove ${confirmState?.member.email ?? ""} from ${activeGroup?.name ?? "this group"}?`
        }
        onCancel={() => setConfirmState(null)}
        onConfirm={handleConfirmAction}
        open={confirmState !== null}
        title={confirmState?.kind === "reset_invite" ? "Reset invite code?" : "Remove group member?"}
        tone={confirmState?.kind === "remove_member" ? "danger" : "primary"}
      />
    </>
  );
}
