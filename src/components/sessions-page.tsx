"use client";

import { ArrowRight, CirclePlus, Copy, Pencil, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import GetStarted from "@/components/get-started";
import InstallBanner from "@/components/install-banner";
import ConfirmDialog from "@/components/confirm-dialog";
import LiveNow from "@/components/live-now";
import SessionWorkflow from "@/components/session-workflow";
import { SkeletonList } from "@/components/skeleton";
import SwipeRow from "@/components/swipe-row";
import type { ToastOptions, ToastTone } from "@/hooks/use-toast";
import { getBanterEnabled, pickToastBanter } from "@/lib/memes";
import { haptic } from "@/lib/haptics";
import {
  canDeleteSession,
  formatPaise,
  formatSessionDate,
  type BadmintonSession,
  type SessionStatus,
} from "@/lib/finance";
import { formatPairNames, type MatchRecord } from "@/lib/matches";
import type { SessionMatchRouteView } from "@/lib/navigation";
import type { Player } from "@/lib/players";
import type { BettingPayment } from "@/lib/settlement";

export default function SessionsPage({
  activePlayers,
  bettingPayments,
  canManage,
  isLoading = false,
  matches,
  matchView,
  playerViewId,
  onAddInlinePlayer,
  onAddPlayer,
  onChangeMatchView,
  onChangePlayerView,
  onDeleteMatch,
  onDeleteSession,
  onDeleteSummary,
  onCreateSession,
  onEditSession,
  onEditPlayer,
  onRequestDeletePlayer,
  onEndSession,
  onRecordCourtPayment,
  onUndoCourtPayment,
  onRecordSettlement,
  onUndoSettlement,
  onResolveMatch,
  onSelectSession,
  onOpenMatch,
  onSaveSession,
  onStartMatch,
  onUpdateMatch,
  onUpdateStatus,
  onNotify,
  players,
  selectedSessionId,
  sessions,
}: {
  activePlayers: Player[];
  bettingPayments: BettingPayment[];
  canManage: boolean;
  /** True while the workspace is being (re)loaded; shows placeholders instead of the empty state. */
  isLoading?: boolean;
  matches: MatchRecord[];
  matchView: SessionMatchRouteView;
  playerViewId: string | null;
  onAddInlinePlayer: (name: string) => { ok: true; player: Player } | { ok: false; error: string };
  onAddPlayer: () => void;
  onChangeMatchView: (view: SessionMatchRouteView, historyMode?: "push" | "replace") => void;
  onChangePlayerView: (playerId: string | null) => void;
  onDeleteMatch: (matchId: string) => boolean | Promise<boolean>;
  onDeleteSession: (sessionId: string) => boolean | Promise<boolean>;
  onDeleteSummary: (sessionId: string) => boolean | Promise<boolean>;
  onCreateSession: () => void;
  onEditSession: (session: BadmintonSession) => void;
  onEditPlayer: (player: Player) => void;
  onRequestDeletePlayer: (player: Player) => void;
  onOpenMatch: (sessionId: string, matchId: string) => void;
  onEndSession: (sessionId: string) => boolean | Promise<boolean>;
  onRecordCourtPayment: (sessionId: string, fromPlayerId: string, amountPaise: number) => boolean | Promise<boolean>;
  onUndoCourtPayment: (sessionId: string, paymentId: string) => boolean | Promise<boolean>;
  onRecordSettlement: (
    fromPlayerId: string,
    toPlayerId: string,
    amountPaise: number,
    settlementType?: "betting" | "combined",
  ) => boolean | Promise<boolean>;
  onUndoSettlement: (settlementId: string) => boolean | Promise<boolean>;
  onResolveMatch: (sessionId: string, match: MatchRecord) => boolean | Promise<boolean>;
  onSelectSession: (sessionId: string | null) => void;
  onSaveSession: (session: BadmintonSession) => boolean | Promise<boolean>;
  onStartMatch: (sessionId: string, match: MatchRecord) => { ok: true } | { ok: false; error: string } | Promise<{ ok: true } | { ok: false; error: string }>;
  onUpdateMatch: (match: MatchRecord) => boolean | Promise<boolean>;
  onUpdateStatus: (sessionId: string, status: SessionStatus) => boolean | Promise<boolean>;
  onNotify: (message: string, tone?: ToastTone, options?: ToastOptions) => void;
  players: Player[];
  selectedSessionId: string | null;
  sessions: BadmintonSession[];
}) {
  const [error, setError] = useState("");
  const [confirmState, setConfirmState] = useState<{
    kind: "cancel" | "delete" | "delete_summary";
    session: BadmintonSession;
  } | null>(null);

  function requestCancelSession(session: BadmintonSession) {
    setConfirmState({ kind: "cancel", session });
  }

  function requestDeleteSession(session: BadmintonSession) {
    const relatedMatchCount = matches.filter((match) => match.sessionId === session.id).length;
    if (!canDeleteSession(session, relatedMatchCount)) {
      setError("Sessions with matches or recorded payments can be removed from their completed summary.");
      return;
    }
    setConfirmState({ kind: "delete", session });
  }

  function requestDeleteSummary(session: BadmintonSession) {
    setConfirmState({ kind: "delete_summary", session });
  }

  async function handleConfirmAction() {
    if (!confirmState) return;
    const { kind, session } = confirmState;
    setConfirmState(null);
    if (kind === "cancel") {
      if (!(await onUpdateStatus(session.id, "cancelled"))) {
        setError("The session status could not be saved.");
      } else {
        setError("");
        onNotify(`Cancelled “${session.name}”.`, "info");
      }
      return;
    }

    if (kind === "delete_summary") {
      if (!(await onDeleteSummary(session.id))) {
        setError("The session summary could not be deleted.");
      } else {
        setError("");
        onNotify(`Deleted “${session.name}” summary and involved settlements.`, "info");
      }
      return;
    }

    if (!(await onDeleteSession(session.id))) {
      setError("The session could not be deleted.");
    } else {
      setError("");
      onNotify(`Deleted “${session.name}”.`);
    }
  }

  async function copySummaryCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      onNotify(`Summary code ${code} copied.`);
    } catch {
      onNotify(`Summary code: ${code}`, "info");
    }
  }

  const playerMap = useMemo(
    () => new Map(players.map((player) => [player.id, player])),
    [players],
  );
  const matchCountBySessionId = useMemo(() => {
    const counts = new Map<string, number>();
    for (const match of matches) {
      counts.set(match.sessionId, (counts.get(match.sessionId) ?? 0) + 1);
    }
    return counts;
  }, [matches]);

  const orderedSessions = useMemo(
    () => [...sessions].sort((a, b) =>
      `${b.sessionDate}T${b.startTime}`.localeCompare(`${a.sessionDate}T${a.startTime}`)),
    [sessions],
  );
  const liveMatchesAcrossSessions = useMemo(
    () => matches
      .filter((match) => match.status === "in_progress" && sessions.some((item) => item.id === match.sessionId))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    [matches, sessions],
  );
  const [busyMatchIds, setBusyMatchIds] = useState<ReadonlySet<string>>(() => new Set());
  const busyRef = useRef(new Set<string>());

  async function handleQuickWinner(match: MatchRecord, side: "A" | "B") {
    if (busyRef.current.has(match.id)) return;
    busyRef.current.add(match.id);
    setBusyMatchIds(new Set(busyRef.current));
    try {
      const playerName = (id: string) => playerMap.get(id)?.name ?? "Player";
      const winnerNames = formatPairNames(side === "A" ? match.teamAPlayerIds : match.teamBPlayerIds, playerName);
      const result: MatchRecord = {
        ...match,
        winningTeam: side,
        status: "completed",
        gameScores: match.gameScores ?? [],
        updatedAt: new Date().toISOString(),
      };
      const saved = await onResolveMatch(match.sessionId, result);
      if (!saved) {
        onNotify("Could not save the result. Try again.", "error");
        return;
      }
      haptic("win");
      const banterSuffix = getBanterEnabled() ? ` · ${pickToastBanter(match.id)}` : "";
      onNotify(`Match #${match.matchNumber}: ${winnerNames} won${banterSuffix}`, "success", {
        action: {
          label: "Undo",
          onClick: () => {
            void onUpdateMatch({ ...result, winningTeam: null, status: "in_progress", updatedAt: new Date().toISOString() });
          },
        },
      });
    } finally {
      busyRef.current.delete(match.id);
      setBusyMatchIds(new Set(busyRef.current));
    }
  }

  const selectedSession = sessions.find((session) => session.id === selectedSessionId);

  if (selectedSession) {
    return (
      <SessionWorkflow
        key={selectedSession.id}
        bettingPayments={bettingPayments}
        canManage={canManage}
        matchView={matchView}
        playerViewId={playerViewId}
        matches={matches.filter((match) => match.sessionId === selectedSession.id)}
        onAddInlinePlayer={onAddInlinePlayer}
        onAddPlayer={onAddPlayer}
        onBack={() => onSelectSession(null)}
        onChangeMatchView={onChangeMatchView}
        onChangePlayerView={onChangePlayerView}
        onDeleteMatch={onDeleteMatch}
        onDeleteSummary={onDeleteSummary}
        onEditPlayer={onEditPlayer}
        onEditSession={() => onEditSession(selectedSession)}
        onEndSession={onEndSession}
        onNotify={onNotify}
        onRecordCourtPayment={onRecordCourtPayment}
        onRecordSettlement={onRecordSettlement}
        onRequestDeletePlayer={onRequestDeletePlayer}
        onResolveMatch={onResolveMatch}
        onStartMatch={onStartMatch}
        onUndoCourtPayment={onUndoCourtPayment}
        onUndoSettlement={onUndoSettlement}
        onUpdateMatch={onUpdateMatch}
        onUpdateSession={onSaveSession}
        players={players}
        session={selectedSession}
      />
    );
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Sessions</h1>
          <p>Run 1v1 or 2v2 matches courtside and settle at the end.</p>
        </div>
        {canManage && <button className="button button-primary" onClick={onCreateSession} type="button"><CirclePlus size={15} />New session</button>}
      </div>

      <InstallBanner />

      {error && <p className="form-error" role="alert">{error}</p>}

      {sessions.length === 0 && isLoading && <SkeletonList count={3} kind="card" />}

      {sessions.length === 0 && !isLoading && (
        <GetStarted
          steps={[
            { label: "Add your players", hint: "Everyone who plays with you.", done: activePlayers.length > 0, action: canManage ? { label: "Add player", onClick: onAddPlayer } : undefined },
            { label: "Book a session", hint: "Pick the day, court cost and who is playing.", done: sessions.length > 0, action: canManage ? { label: "New session", onClick: onCreateSession } : undefined },
            { label: "Play and score a match", hint: "Pick teams, tap the winner, money is worked out for you.", done: matches.length > 0 },
          ]}
        />
      )}

      <LiveNow
        canManage={canManage}
        contextLabel={(match) => {
          const owner = sessions.find((item) => item.id === match.sessionId);
          return owner ? formatSessionDate(owner.sessionDate) : null;
        }}
        busyMatchIds={busyMatchIds}
        matches={liveMatchesAcrossSessions}
        onOpen={(match) => onOpenMatch(match.sessionId, match.id)}
        onQuickWinner={(match, side) => void handleQuickWinner(match, side)}
        playerName={(id) => playerMap.get(id)?.name ?? "Player"}
      />

      <div className="sessions-list">
        {orderedSessions.map((session, sessionIndex) => {
          const booker = playerMap.get(session.bookedByPlayerId);
          const matchCount = matchCountBySessionId.get(session.id) ?? 0;
          const canOpenSession = (target: BadmintonSession) => target.status !== "cancelled" && (canManage || target.status === "completed" || target.status === "active");

          return (
            <SwipeRow
              index={sessionIndex}
              key={session.id}
              swipeLeft={canManage
                ? {
                  label: "Delete",
                  icon: <Trash2 size={16} />,
                  tone: "danger",
                  onTrigger: () => (canDeleteSession(session, matchCount) ? requestDeleteSession(session) : requestDeleteSummary(session)),
                }
                : undefined}
            >
            <article
              className={`sc-card sc-${session.status}${canOpenSession(session) ? " is-openable" : ""}`}
              // The whole card opens the session; its own buttons (copy, edit, delete, open) keep their own actions.
              onClick={canOpenSession(session) ? (event) => {
                if ((event.target as HTMLElement).closest("button, a, input")) return;
                haptic("tap");
                onSelectSession(session.id);
              } : undefined}
            >
              <div className="sc-head">
                <div className="sc-title">
                  <h2>{session.name}</h2>
                  <p>{formatSessionDate(session.sessionDate)} · {session.startTime}–{session.endTime}{booker ? ` · ${booker.name} booked` : ""}</p>
                </div>
                <span className={`session-status status-${session.status}`}>{session.status === "active" ? "Live" : session.status}</span>
              </div>

              <dl className="sc-stats">
                <div><dt>Players</dt><dd>{session.playerIds.length}</dd></div>
                <div><dt>Matches</dt><dd>{matchCount}</dd></div>
                <div><dt>Court</dt><dd>{formatPaise(session.courtCostPaise)}</dd></div>
              </dl>

              <div className="sc-foot">
                {session.summaryCode && session.status !== "cancelled" ? (
                  <button
                    aria-label={`Copy summary code ${session.summaryCode}`}
                    className="summary-code-chip"
                    onClick={() => void copySummaryCode(session.summaryCode!)}
                    title="Copy session summary code"
                    type="button"
                  >
                    <Copy size={12} />
                    <span>{session.summaryCode}</span>
                  </button>
                ) : <span />}
                <div className="sc-actions">
                  {canManage && (session.status === "scheduled" || session.status === "active") && (
                    <button aria-label={`Edit ${session.name}`} className="icon-button" onClick={() => onEditSession(session)} title="Edit session" type="button"><Pencil size={15} /></button>
                  )}
                  {canManage && session.status === "scheduled" && <button className="text-action" onClick={() => requestCancelSession(session)} type="button">Cancel</button>}
                  {canManage && canDeleteSession(session, matchCount) ? (
                    <button aria-label={`Delete ${session.name}`} className="icon-button delete-session-button" onClick={() => requestDeleteSession(session)} title="Delete session" type="button"><Trash2 size={15} /></button>
                  ) : canManage ? (
                    <button aria-label={`Delete summary for ${session.name}`} className="icon-button delete-session-button" onClick={() => requestDeleteSummary(session)} title="Delete session & settlements" type="button"><Trash2 size={15} /></button>
                  ) : null}
                  {canOpenSession(session) && (
                    <button
                      aria-label={`${session.status === "completed" ? "Open summary of" : session.status === "active" ? "Open" : "Start"} ${session.name}`}
                      className="button button-primary"
                      onClick={() => onSelectSession(session.id)}
                      type="button"
                    >
                      {session.status === "completed" ? "Summary" : session.status === "active" ? "Open" : "Start"}
                      <ArrowRight size={14} />
                    </button>
                  )}
                </div>
              </div>
            </article>
            </SwipeRow>
          );
        })}
      </div>

      <ConfirmDialog
        cancelLabel={confirmState?.kind === "cancel" ? "Keep session" : "Cancel"}
        confirmLabel={
          confirmState?.kind === "cancel"
            ? "Cancel session"
            : confirmState?.kind === "delete_summary"
              ? "Delete summary"
              : "Delete session"
        }
        description={
          confirmState?.kind === "cancel"
            ? `Cancel “${confirmState.session.name}”?`
            : confirmState?.kind === "delete_summary"
              ? `Delete “${confirmState.session.name}” along with its matches, court reimbursements, and all betting settlements it was involved in? This cannot be undone.`
              : `Permanently delete “${confirmState?.session.name ?? ""}”? This cannot be undone.`
        }
        onCancel={() => setConfirmState(null)}
        onConfirm={handleConfirmAction}
        open={confirmState !== null}
        title={
          confirmState?.kind === "cancel"
            ? "Cancel this session?"
            : confirmState?.kind === "delete_summary"
              ? "Delete session summary?"
              : "Delete this session?"
        }
        tone={confirmState?.kind === "cancel" ? "primary" : "danger"}
      />
    </>
  );
}
