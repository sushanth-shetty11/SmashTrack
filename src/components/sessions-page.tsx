"use client";

import { ArrowRight, CalendarDays, Check, CirclePlus, Copy, Pencil, ShieldAlert, Trash2, X } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import SessionWorkflow from "@/components/session-workflow";
import type { ToastTone } from "@/hooks/use-toast";
import {
  canDeleteSession,
  formatPaise,
  formatSessionDate,
  paiseToRupeeInput,
  parseRupeesToPaise,
  splitCourtCost,
  type BadmintonSession,
  type SessionStatus,
} from "@/lib/finance";
import type { MatchRecord } from "@/lib/matches";
import { getPlayerInitials, type Player } from "@/lib/players";
import { getCourtPaidByPlayer } from "@/lib/settlement";

export default function SessionsPage({
  activePlayers,
  canManage,
  matches,
  mode,
  onAddPlayer,
  onDeleteSession,
  onDeleteSummary,
  onCreateSession,
  onEditSession,
  onEditPlayer,
  onRequestDeletePlayer,
  onEndSession,
  onRecordCourtPayment,
  onResolveMatch,
  onSelectSession,
  onSaveSession,
  onStartMatch,
  onUpdateStatus,
  onNotify,
  players,
  selectedSessionId,
  sessions,
}: {
  activePlayers: Player[];
  canManage: boolean;
  matches: MatchRecord[];
  mode: "local" | "supabase";
  onAddPlayer: () => void;
  onDeleteSession: (sessionId: string) => boolean | Promise<boolean>;
  onDeleteSummary: (sessionId: string) => boolean | Promise<boolean>;
  onCreateSession: () => void;
  onEditSession: (session: BadmintonSession) => void;
  onEditPlayer: (player: Player) => void;
  onRequestDeletePlayer: (player: Player) => void;
  onEndSession: (sessionId: string) => boolean | Promise<boolean>;
  onRecordCourtPayment: (sessionId: string, fromPlayerId: string, amountPaise: number) => boolean | Promise<boolean>;
  onResolveMatch: (sessionId: string, match: MatchRecord) => boolean | Promise<boolean>;
  onSelectSession: (sessionId: string | null) => void;
  onSaveSession: (session: BadmintonSession) => boolean | Promise<boolean>;
  onStartMatch: (sessionId: string, match: MatchRecord) => boolean | Promise<boolean>;
  onUpdateStatus: (sessionId: string, status: SessionStatus) => boolean | Promise<boolean>;
  onNotify: (message: string, tone?: ToastTone) => void;
  players: Player[];
  selectedSessionId: string | null;
  sessions: BadmintonSession[];
}) {
  const [error, setError] = useState("");
  const [paymentTarget, setPaymentTarget] = useState<{ sessionId: string; playerId: string; duePaise: number } | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentError, setPaymentError] = useState("");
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

  function openPayment(sessionId: string, playerId: string, duePaise: number) {
    setPaymentTarget({ sessionId, playerId, duePaise });
    setPaymentAmount(paiseToRupeeInput(duePaise));
    setPaymentError("");
  }

  async function savePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!paymentTarget) return;
    const amountPaise = parseRupeesToPaise(paymentAmount);
    if (amountPaise === null || amountPaise <= 0 || amountPaise > paymentTarget.duePaise) {
      setPaymentError("Enter an amount greater than ₹0 and no more than the remaining share.");
      return;
    }
    if (!(await onRecordCourtPayment(paymentTarget.sessionId, paymentTarget.playerId, amountPaise))) {
      setPaymentError("This payment could not be recorded. Refresh the session and try again.");
      return;
    }
    setPaymentTarget(null);
    onNotify(`${formatPaise(amountPaise)} court payment recorded.`);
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
  const selectedSession = sessions.find((session) => session.id === selectedSessionId);

  if (selectedSession) {
    return (
      <SessionWorkflow
        key={selectedSession.id}
        canManage={canManage}
        matches={matches.filter((match) => match.sessionId === selectedSession.id)}
        onAddPlayer={onAddPlayer}
        onBack={() => onSelectSession(null)}
        onDeleteSummary={onDeleteSummary}
        onEditPlayer={onEditPlayer}
        onEndSession={onEndSession}
        onNotify={onNotify}
        onRequestDeletePlayer={onRequestDeletePlayer}
        onResolveMatch={onResolveMatch}
        onStartMatch={onStartMatch}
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
          <p className="eyebrow">COURT BOOKINGS & ATTENDANCE</p>
          <h1>SESSIONS</h1>
          <p>Set the court, confirm players, and run matches inside one session.</p>
        </div>
        {canManage && <button className="button button-primary" onClick={onCreateSession} type="button"><CirclePlus size={15} />New session</button>}
      </div>

      {mode === "local" && (
        <div className="local-notice" role="status">
          <ShieldAlert size={16} />
          <span><strong>Local development mode.</strong> Sessions and payment entries are stored only in this browser.</span>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}

      {sessions.length === 0 && (
        <div className="empty-state session-empty">
          <CalendarDays size={20} />
          <strong>{activePlayers.length === 0 ? "Start with a court booking" : "No sessions booked yet"}</strong>
          <p>{activePlayers.length === 0
            ? "Pick or type the court booker’s name first to start a session."
            : "Create a session to set the court cost, choose attendees, and calculate each person’s share."}</p>
          {canManage && <button className="button button-primary" onClick={onCreateSession} type="button"><CirclePlus size={15} />Create first session</button>}
        </div>
      )}

      <div className="sessions-list">
        {orderedSessions.map((session) => {
          const shares = splitCourtCost(session.courtCostPaise, session.playerIds);
          const booker = playerMap.get(session.bookedByPlayerId);
          const amountReceived = session.courtPayments.reduce((sum, payment) => sum + payment.amountPaise, 0);
          const amountToReceive = session.playerIds
            .filter((id) => id !== session.bookedByPlayerId)
            .reduce((sum, id) => sum + (shares[id] ?? 0), 0);

          return (
            <article className="session-card" key={session.id}>
              <div className="session-card-header">
                <div>
                  <div className="session-title-line">
                    <h2>{session.name}</h2>
                    <span className={`session-status status-${session.status}`}>{session.status === "active" ? "Live" : session.status}</span>
                  </div>
                  <p>{formatSessionDate(session.sessionDate)} · {session.startTime}–{session.endTime}</p>
                </div>
                {canManage && session.status === "scheduled" && (
                  <button className="button button-secondary" onClick={() => onEditSession(session)} type="button"><Pencil size={14} />Edit</button>
                )}
              </div>

              <div className="session-metrics">
                <div><span>Court cost</span><strong>{formatPaise(session.courtCostPaise)}</strong></div>
                <div><span>Attending</span><strong>{session.playerIds.length} players</strong></div>
                <div><span>Default bet</span><strong>{formatPaise(session.defaultBetPaise)}</strong></div>
                <div><span>Paid by</span><strong>{booker?.name ?? "Unknown player"}</strong></div>
              </div>

              <div className="court-ledger">
                <div className="court-ledger-heading">
                  <div>
                    <h3>COURT EXPENSE SPLIT</h3>
                    <span>
                      {session.status === "cancelled"
                        ? "Session cancelled · no court reimbursements owed"
                        : `${formatPaise(amountReceived)} of ${formatPaise(amountToReceive)} received by ${booker?.name ?? "the booker"}`}
                    </span>
                  </div>
                  <span className="court-share-total">{session.status === "cancelled" ? "₹0 due" : `${formatPaise(session.courtCostPaise)} total`}</span>
                </div>
                {session.status !== "cancelled" && (
                  <div className="court-rows">
                    {session.playerIds.map((playerId) => {
                      const player = playerMap.get(playerId);
                      const sharePaise = shares[playerId] ?? 0;
                      const paidPaise = getCourtPaidByPlayer(session, playerId);
                      const isBooker = playerId === session.bookedByPlayerId;
                      const duePaise = Math.max(0, sharePaise - paidPaise);
                      const isSettled = isBooker || duePaise === 0;
                      return (
                        <div className="court-row" key={playerId}>
                          <span className="player-avatar">{player ? getPlayerInitials(player.name) : "?"}</span>
                          <span className="court-player-copy"><strong>{player?.name ?? "Removed player"}</strong><span>Share {formatPaise(sharePaise)}{isBooker ? " · paid upfront" : ""}</span></span>
                          <span className={`court-payment-status${isSettled ? " paid" : paidPaise ? " partial" : ""}`}>
                            {isBooker ? "Booker" : duePaise === 0 ? "Paid" : paidPaise > 0 ? `${formatPaise(paidPaise)} paid` : "Unpaid"}
                          </span>
                          {canManage && !isBooker && duePaise > 0 && (
                            <button className="text-action" onClick={() => openPayment(session.id, playerId, duePaise)} type="button">Record</button>
                          )}
                          {!isBooker && duePaise === 0 && paidPaise > 0 && <span className="court-due">Settled</span>}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="session-card-footer">
                <div className="session-footer-meta">
                  <span>{session.playerIds.length} attending · {session.status === "scheduled" ? "Not started" : session.status === "active" ? "In progress" : session.status === "cancelled" ? "Cancelled" : "Session closed"}</span>
                  {session.summaryCode && session.status !== "cancelled" && (
                    <button
                      aria-label={`Copy summary code ${session.summaryCode}`}
                      className="summary-code-chip"
                      onClick={() => void copySummaryCode(session.summaryCode!)}
                      title="Copy session summary code"
                      type="button"
                    >
                      <Copy size={12} />
                      <span>Code: {session.summaryCode}</span>
                    </button>
                  )}
                </div>
                <div>
                  {canManage && session.status === "scheduled" && <button className="text-action" onClick={() => requestCancelSession(session)} type="button">Cancel session</button>}
                  {canManage && canDeleteSession(session, matchCountBySessionId.get(session.id) ?? 0) ? (
                    <button aria-label={`Delete ${session.name}`} className="icon-button delete-session-button" onClick={() => requestDeleteSession(session)} title="Delete session" type="button"><Trash2 size={15} /></button>
                  ) : canManage ? (
                    <button aria-label={`Delete summary for ${session.name}`} className="icon-button delete-session-button" onClick={() => requestDeleteSummary(session)} title="Delete session & settlements" type="button"><Trash2 size={15} /></button>
                  ) : null}
                  {session.status !== "cancelled" && (canManage || session.status === "completed" || session.status === "active") && (
                    <button className="button button-primary" onClick={() => onSelectSession(session.id)} type="button">
                      {session.status === "completed" ? "View summary" : session.status === "active" ? "Open live session" : "Continue setup"}
                      <ArrowRight size={14} />
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {paymentTarget && (
        <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) setPaymentTarget(null); }}>
          <section aria-labelledby="payment-dialog-title" aria-modal="true" className="modal" role="dialog">
            <div className="modal-heading">
              <div><h2 id="payment-dialog-title">Record court payment</h2><p>Enter the amount actually received. This will be added to the payment history.</p></div>
              <button aria-label="Close dialog" className="icon-button" onClick={() => setPaymentTarget(null)} type="button"><X size={17} /></button>
            </div>
            <form onSubmit={savePayment}>
              <div className="field">
                <label htmlFor="court-payment-amount">Amount received (₹)</label>
                <input autoFocus id="court-payment-amount" inputMode="decimal" onChange={(event) => setPaymentAmount(event.target.value)} value={paymentAmount} />
                <span className="field-hint">Remaining share: {formatPaise(paymentTarget.duePaise)}</span>
              </div>
              {paymentError && <p className="form-error" role="alert">{paymentError}</p>}
              <div className="modal-actions">
                <button className="button button-secondary" onClick={() => setPaymentTarget(null)} type="button">Cancel</button>
                <button className="button button-primary" type="submit"><Check size={15} />Confirm payment</button>
              </div>
            </form>
          </section>
        </div>
      )}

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
