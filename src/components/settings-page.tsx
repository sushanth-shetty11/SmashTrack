"use client";

import { Check, Copy, LogOut, RefreshCw, Trash2, UsersRound } from "lucide-react";
import { useState } from "react";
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
}) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function copyInviteCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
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
    setBusy(false);
  }

  async function handleRemoveMember(member: GroupMember) {
    if (!window.confirm(`Remove ${member.email} from ${activeGroup?.name ?? "this group"}?`)) return;
    setError("");
    setBusy(true);
    const ok = await onRemoveMember(member.userId);
    if (!ok) setError("Could not remove that member.");
    setBusy(false);
  }

  async function handleResetInvite() {
    if (!window.confirm("Generate a new invite code? The previous code will stop working.")) return;
    setError("");
    setBusy(true);
    const ok = await onRegenerateInviteCode();
    if (!ok) setError("Could not regenerate invite code.");
    setBusy(false);
  }

  if (mode === "local") {
    return (
      <>
        <div className="page-heading">
          <div><p className="eyebrow">PREFERENCES & DATA</p><h1>Settings</h1><p>Storage and application status.</p></div>
        </div>
        <div className="notice-panel">
          <h2>Data connection</h2>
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
      </>
    );
  }

  const isOrganizer = activeGroup?.role === "organizer";

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">ACCOUNT & GROUP</p><h1>Settings</h1><p>Manage your Supabase session, active group, and member permissions.</p></div>
        <button className="button button-secondary" onClick={onSignOut} type="button">
          <LogOut size={14} />Sign out
        </button>
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="settings-stack">
        <div className="notice-panel">
          <h2>Account & active group</h2>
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
                  <button aria-label="Regenerate invite code" className="icon-button" disabled={busy} onClick={handleResetInvite} title="Regenerate invite code" type="button">
                    <RefreshCw size={14} />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="notice-panel">
          <h2>Group members ({members.length})</h2>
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
                            onClick={() => handleRemoveMember(member)}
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
    </>
  );
}
