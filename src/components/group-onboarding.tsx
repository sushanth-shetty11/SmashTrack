"use client";

import { ArrowRight, CirclePlus, LogOut, UsersRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Brand } from "@/components/ui-primitives";
import type { AuthUser, GroupSummary } from "@/lib/workspace-types";

export default function GroupOnboarding({
  user,
  onGroupReady,
  onSignOut,
  onCancel,
}: {
  user: AuthUser;
  onGroupReady: (group: GroupSummary) => Promise<void>;
  onSignOut: () => Promise<void>;
  onCancel?: () => void;
}) {
  const [groupName, setGroupName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState("");

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = groupName.trim();
    if (!trimmed) {
      setError("Enter a name for your badminton group.");
      return;
    }
    setError("");
    setBusy("create");
    try {
      const response = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", name: trimmed }),
      });
      const payload = (await response.json()) as { group?: GroupSummary; error?: string };
      if (!response.ok || !payload.group) {
        setError(payload.error ?? "Could not create group.");
        return;
      }
      await onGroupReady(payload.group);
    } catch {
      setError("Network error while creating the group.");
    } finally {
      setBusy(null);
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = inviteCode.trim();
    if (!trimmed) {
      setError("Enter an invite code.");
      return;
    }
    setError("");
    setBusy("join");
    try {
      const response = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "join", inviteCode: trimmed }),
      });
      const payload = (await response.json()) as { group?: GroupSummary; error?: string };
      if (!response.ok || !payload.group) {
        setError(payload.error ?? "Could not join group.");
        return;
      }
      await onGroupReady(payload.group);
    } catch {
      setError("Network error while joining the group.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="auth-shell">
      <div className="onboarding-card">
        <div className="onboarding-topbar">
          <Brand onClick={() => undefined} />
          <div className="onboarding-user">
            <span>{user.email}</span>
            {onCancel && (
              <button className="button button-secondary" onClick={onCancel} type="button">
                Back
              </button>
            )}
            <button className="button button-quiet" onClick={onSignOut} type="button">
              <LogOut size={14} />Sign out
            </button>
          </div>
        </div>

        <div className="auth-header">
          <p className="eyebrow">GROUP SETUP</p>
          <h1>Create or join a badminton group</h1>
          <p>Groups keep your roster, sessions, match history, and balances synced across everyone’s phone.</p>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}

        <div className="onboarding-grid">
          <form className="onboarding-panel" onSubmit={handleCreate}>
            <div className="onboarding-panel-head">
              <span className="quick-icon"><CirclePlus size={17} /></span>
              <div>
                <h2>Create a new group</h2>
                <p>You’ll start as the organizer and get an invite code to share.</p>
              </div>
            </div>
            <div className="field">
              <label htmlFor="create-group-name">Group name</label>
              <input
                id="create-group-name"
                maxLength={80}
                onChange={(event) => setGroupName(event.target.value)}
                placeholder="Sunday Shuttle Club"
                value={groupName}
              />
            </div>
            <button className="button button-primary" disabled={busy !== null} type="submit">
              {busy === "create" ? "Creating…" : "Create group"}
              <ArrowRight size={15} />
            </button>
          </form>

          <form className="onboarding-panel" onSubmit={handleJoin}>
            <div className="onboarding-panel-head">
              <span className="quick-icon"><UsersRound size={17} /></span>
              <div>
                <h2>Join with an invite code</h2>
                <p>Ask your group organizer for their 8-character invite code.</p>
              </div>
            </div>
            <div className="field">
              <label htmlFor="join-invite-code">Invite code</label>
              <input
                id="join-invite-code"
                maxLength={20}
                onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
                placeholder="A1B2C3D4"
                value={inviteCode}
              />
            </div>
            <button className="button button-secondary" disabled={busy !== null} type="submit">
              {busy === "join" ? "Joining…" : "Join group"}
              <ArrowRight size={15} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
