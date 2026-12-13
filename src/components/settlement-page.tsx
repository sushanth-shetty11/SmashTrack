"use client";

import EmptyState from "@/components/empty-state";
import { BanterStrip } from "@/components/banter-card";
import { pickSettlementBanter } from "@/lib/memes";
import { BadgeIndianRupee, Check, Share2 } from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import SettleProgress from "@/components/settle-progress";
import SettlementTransferRow from "@/components/settlement-transfer-row";
import type { ToastTone } from "@/hooks/use-toast";
import AnimatedNumber from "@/components/animated-number";
import { formatPaise, formatSessionDate, type BadmintonSession } from "@/lib/finance";
import type { MatchRecord } from "@/lib/matches";
import type { Player } from "@/lib/players";
import {
  getBettingBalances,
  getBettingOutstandingPaise,
  getCombinedBalances,
  getCombinedSuggestions,
  getCourtOutstandingPaise,
  getCourtSuggestions,
  getNetBettingSuggestions,
  partitionSettlementsBySession,
  type BettingPayment,
} from "@/lib/settlement";

/** Session-grouped Settlement tab: match payouts and optional court fee splits shown per session. */
export default function SettlementPage({
  canManage,
  sessions,
  matches,
  players,
  bettingPayments,
  onGoToSessions,
  onRecordCourtPayment,
  onUndoCourtPayment,
  onRecordBettingPayment,
  onUndoSettlement,
  onNotify,
}: {
  canManage: boolean;
  sessions: BadmintonSession[];
  matches: MatchRecord[];
  players: Player[];
  bettingPayments: BettingPayment[];
  onGoToSessions: () => void;
  onRecordCourtPayment: (sessionId: string, fromPlayerId: string, amountPaise: number) => boolean | Promise<boolean>;
  onUndoCourtPayment: (sessionId: string, paymentId: string) => boolean | Promise<boolean>;
  onRecordBettingPayment: (
    fromPlayerId: string,
    toPlayerId: string,
    amountPaise: number,
    settlementType?: "betting" | "combined",
    sessionId?: string,
  ) => boolean | Promise<boolean>;
  onUndoSettlement: (settlementId: string) => boolean | Promise<boolean>;
  onNotify: (message: string, tone?: ToastTone) => void;
}) {
  // Court fees stay separate by default; segmented bar switches to Combined + Court.
  const [includeCourtFees, setIncludeCourtFees] = useState(false);
  const [filterMode, setFilterMode] = useState<"all" | "open" | "settled">("all");
  const [nudgeDismissed, setNudgeDismissed] = useState(false);

  const playerMap = useMemo(
    () => new Map(players.map((player) => [player.id, player.name])),
    [players],
  );
  const activeSessions = useMemo(
    () => [...sessions]
      .filter((session) => session.status !== "cancelled")
      .sort((a, b) => `${b.sessionDate}T${b.startTime}`.localeCompare(`${a.sessionDate}T${a.startTime}`)),
    [sessions],
  );
  const partitionedPayments = useMemo(
    () => partitionSettlementsBySession(activeSessions, matches, bettingPayments),
    [activeSessions, matches, bettingPayments],
  );

  function playerName(id: string) {
    return playerMap.get(id) ?? "Removed player";
  }

  async function handleMarkCourtPaid(sessionId: string, fromPlayerId: string, amountPaise: number) {
    const ok = await onRecordCourtPayment(sessionId, fromPlayerId, amountPaise);
    if (!ok) {
      onNotify("Could not mark court share paid. Try again.", "error");
      return;
    }
    onNotify(`${formatPaise(amountPaise)} marked paid.`);
  }

  async function handleMarkSettlementPaid(
    fromPlayerId: string,
    toPlayerId: string,
    amountPaise: number,
    settlementType: "betting" | "combined",
    sessionId: string,
  ) {
    const ok = await onRecordBettingPayment(fromPlayerId, toPlayerId, amountPaise, settlementType, sessionId);
    if (!ok) {
      onNotify("Could not mark transfer paid. Try again.", "error");
      return;
    }
    onNotify(`${formatPaise(amountPaise)} marked paid.`);
  }

  async function handleUndoSettlement(settlementId: string) {
    const ok = await onUndoSettlement(settlementId);
    if (!ok) {
      onNotify("Could not undo payment.", "error");
      return;
    }
    onNotify("Payment undone.", "info");
  }

  async function handleUndoCourtPayment(sessionId: string, paymentId: string) {
    const ok = await onUndoCourtPayment(sessionId, paymentId);
    if (!ok) {
      onNotify("Could not undo court payment.", "error");
      return;
    }
    onNotify("Court payment undone.", "info");
  }

  async function handleShareSessionSplit(
    session: BadmintonSession,
    bettingList: ReturnType<typeof getNetBettingSuggestions>,
    courtList: ReturnType<typeof getCourtSuggestions>,
    combinedList: ReturnType<typeof getCombinedSuggestions>,
  ) {
    const header = `${session.name} (${formatSessionDate(session.sessionDate)})`;
    const lines = [header, `Court: ${formatPaise(session.courtCostPaise)}`, ""];
    if (includeCourtFees) {
      lines.push("Combined split (Bets + Court):");
      lines.push(...(combinedList.length > 0
        ? combinedList.map((p) => `• ${playerName(p.fromPlayerId)} → ${playerName(p.toPlayerId)}: ${formatPaise(p.amountPaise)}`)
        : ["• All settled"]));
    } else {
      lines.push("Match bets:");
      lines.push(...(bettingList.length > 0
        ? bettingList.map((p) => `• ${playerName(p.fromPlayerId)} → ${playerName(p.toPlayerId)}: ${formatPaise(p.amountPaise)}`)
        : ["• Settled"]));
      if (courtList.length > 0) {
        lines.push("", `Court (${playerName(session.bookedByPlayerId)}):`);
        lines.push(...courtList.map((p) => `• ${playerName(p.fromPlayerId)} → ${playerName(p.toPlayerId)}: ${formatPaise(p.amountPaise)}`));
      }
    }
    const text = lines.join("\n");
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: header, text });
        return;
      }
    } catch {
      // Fallback to clipboard
    }
    try {
      await navigator.clipboard.writeText(text);
      onNotify("Split copied to clipboard.");
    } catch {
      onNotify("Could not copy split.", "error");
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Settle</h1>
          <p>Grouped by session so everyone sees each day cleanly.</p>
        </div>
      </div>

      {activeSessions.length > 0 && (
        <div className="settle-controls-bar">
          <div className="split-mode-segmented" role="tablist" aria-label="Split calculation mode">
            <button
              aria-selected={!includeCourtFees}
              className={`split-mode-btn${!includeCourtFees ? " is-active" : ""}`}
              onClick={() => setIncludeCourtFees(false)}
              role="tab"
              type="button"
            >
              {!includeCourtFees && (
                <motion.span
                  className="split-mode-pill"
                  layoutId="settle-split-mode"
                  transition={{ damping: 30, stiffness: 420, type: "spring" }}
                />
              )}
              <span>Separate</span>
            </button>
            <button
              aria-selected={includeCourtFees}
              className={`split-mode-btn${includeCourtFees ? " is-active" : ""}`}
              onClick={() => setIncludeCourtFees(true)}
              role="tab"
              type="button"
            >
              {includeCourtFees && (
                <motion.span
                  className="split-mode-pill"
                  layoutId="settle-split-mode"
                  transition={{ damping: 30, stiffness: 420, type: "spring" }}
                />
              )}
              <span>Combined + Court</span>
            </button>
          </div>

          <div className="settle-filter-pills" role="group" aria-label="Filter sessions">
            {(["all", "open", "settled"] as const).map((modeKey) => (
              <button
                className={`settle-filter-pill${filterMode === modeKey ? " is-active" : ""}`}
                key={modeKey}
                onClick={() => setFilterMode(modeKey)}
                type="button"
              >
                {modeKey === "all" ? "All" : modeKey === "open" ? "Open" : "Settled"}
              </button>
            ))}
          </div>
        </div>
      )}

      {activeSessions.length === 0 ? (
        <EmptyState
          description="Once a session has matches, who owes whom shows up here."
          icon={BadgeIndianRupee}
          title="Nothing to settle yet"
        >
          <button className="button button-primary" onClick={onGoToSessions} type="button">Open sessions</button>
        </EmptyState>
      ) : (
        <>
          {!nudgeDismissed && filterMode !== "settled" && (() => {
            const openSessionsCount = activeSessions.filter((session) => {
              const sm = matches.filter((m) => m.sessionId === session.id);
              const sp = partitionedPayments.bySessionId.get(session.id) ?? [];
              const pending = includeCourtFees
                ? getBettingOutstandingPaise(getCombinedBalances([session], sm, sp))
                : getBettingOutstandingPaise(getBettingBalances(sm, sp)) + getCourtOutstandingPaise([session]);
              return pending > 0;
            }).length;
            if (openSessionsCount === 0) return null;
            return (
              <div className="settlement-banter-wrap">
                <BanterStrip
                  onDismiss={() => setNudgeDismissed(true)}
                  pick={pickSettlementBanter(openSessionsCount)}
                />
              </div>
            );
          })()}
          <div className="settlement-session-list">
          {activeSessions.map((session) => {
            const sessionMatches = matches.filter((match) => match.sessionId === session.id);
            const sessionPayments = partitionedPayments.bySessionId.get(session.id) ?? [];
            const bookerName = playerName(session.bookedByPlayerId);

            const recordedBetting = sessionPayments.filter((p) => p.settlementType !== "combined");
            const recordedCombined = sessionPayments.filter((p) => p.settlementType === "combined");

            const bettingSuggestions = getNetBettingSuggestions(sessionMatches, sessionPayments);
            const courtSuggestions = getCourtSuggestions([session]);
            const combinedSuggestions = getCombinedSuggestions([session], sessionMatches, sessionPayments);

            const bettingOwed = getBettingOutstandingPaise(getBettingBalances(sessionMatches, sessionPayments));
            const courtOwed = getCourtOutstandingPaise([session]);
            const combinedOwed = getBettingOutstandingPaise(
              getCombinedBalances([session], sessionMatches, sessionPayments),
            );
            const totalPending = includeCourtFees ? combinedOwed : bettingOwed + courtOwed;
            const recordedPaise = includeCourtFees
              ? recordedCombined.reduce((sum, p) => sum + p.amountPaise, 0)
              : recordedBetting.reduce((sum, p) => sum + p.amountPaise, 0)
                + session.courtPayments.reduce((sum, p) => sum + p.amountPaise, 0);
            if (filterMode === "open" && totalPending === 0) return null;
            if (filterMode === "settled" && totalPending > 0) return null;

            return (
              <section className="settlement-session" key={session.id}>
                <div className="settlement-session-heading">
                  <div>
                    <h3>{session.name}</h3>
                    <span>{formatSessionDate(session.sessionDate)} · {session.startTime}–{session.endTime} · {bookerName}</span>
                  </div>
                  <div className="settle-heading-right">
                    <button
                      aria-label={`Share ${session.name} split`}
                      className="flat-text-action share-split-btn"
                      onClick={() => void handleShareSessionSplit(session, bettingSuggestions, courtSuggestions, combinedSuggestions)}
                      type="button"
                    >
                      <Share2 size={12} />Share
                    </button>
                    <span className={`stand-pill ${totalPending === 0 ? "is-getting" : "is-giving"}`}>
                      {totalPending === 0 ? "Settled" : <><AnimatedNumber animateOnMount={false} format={formatPaise} value={totalPending} /> left</>}
                    </span>
                  </div>
                </div>

                <SettleProgress settledPaise={recordedPaise} totalPaise={recordedPaise + totalPending} />

                {includeCourtFees ? (
                  <div className="session-settle-block">
                    <div className="session-settle-subhead">
                      <strong>Court + Match bets</strong>
                      <span>Court {formatPaise(session.courtCostPaise)} included</span>
                    </div>
                    {combinedSuggestions.length === 0 && recordedCombined.length === 0 ? (
                      <div className="settled-note"><Check size={14} />Everything in this session is settled.</div>
                    ) : (
                      <div className="split-transfer-list">
                        {combinedSuggestions.map((payment, index) => (
                          <SettlementTransferRow
                            amountPaise={payment.amountPaise}
                            canManage={canManage}
                            fromName={playerName(payment.fromPlayerId)}
                            key={`${payment.fromPlayerId}-${payment.toPlayerId}-${index}`}
                            onMarkPaid={() => void handleMarkSettlementPaid(payment.fromPlayerId, payment.toPlayerId, payment.amountPaise, "combined", session.id)}
                            toName={playerName(payment.toPlayerId)}
                          />
                        ))}
                        {recordedCombined.map((payment) => (
                          <SettlementTransferRow
                            amountPaise={payment.amountPaise}
                            canManage={canManage}
                            fromName={playerName(payment.fromPlayerId)}
                            isPaid
                            key={payment.id}
                            onUndo={() => void handleUndoSettlement(payment.id)}
                            toName={playerName(payment.toPlayerId)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="session-settle-block">
                      <div className="session-settle-subhead">
                        <strong>Match bets</strong>
                        <span>{bettingOwed === 0 ? "Settled" : `${formatPaise(bettingOwed)} owed`}</span>
                      </div>
                      {sessionMatches.length === 0 ? (
                        <p className="field-hint">No matches in this session.</p>
                      ) : bettingSuggestions.length === 0 && recordedBetting.length === 0 ? (
                        <div className="settled-note"><Check size={14} />Match bets settled.</div>
                      ) : (
                        <div className="split-transfer-list">
                          {bettingSuggestions.map((payment, index) => (
                            <SettlementTransferRow
                              amountPaise={payment.amountPaise}
                              canManage={canManage}
                              fromName={playerName(payment.fromPlayerId)}
                              key={`${payment.fromPlayerId}-${payment.toPlayerId}-${index}`}
                              onMarkPaid={() => void handleMarkSettlementPaid(payment.fromPlayerId, payment.toPlayerId, payment.amountPaise, "betting", session.id)}
                              toName={playerName(payment.toPlayerId)}
                            />
                          ))}
                          {recordedBetting.map((payment) => (
                            <SettlementTransferRow
                              amountPaise={payment.amountPaise}
                              canManage={canManage}
                              fromName={playerName(payment.fromPlayerId)}
                              isPaid
                              key={payment.id}
                              onUndo={() => void handleUndoSettlement(payment.id)}
                              toName={playerName(payment.toPlayerId)}
                            />
                          ))}
                        </div>
                      )}
                    </div>

                    {session.courtCostPaise > 0 && (
                      <div className="session-settle-block">
                        <div className="session-settle-subhead">
                          <strong>Court fee ({formatPaise(session.courtCostPaise)})</strong>
                          <span>{courtOwed === 0 ? "Settled" : `${formatPaise(courtOwed)} owed`}</span>
                        </div>
                        <div className="split-transfer-list">
                          {courtSuggestions.map((payment, index) => (
                            <SettlementTransferRow
                              amountPaise={payment.amountPaise}
                              canManage={canManage}
                              fromName={playerName(payment.fromPlayerId)}
                              key={`${payment.fromPlayerId}-${payment.toPlayerId}-${index}`}
                              onMarkPaid={() => void handleMarkCourtPaid(session.id, payment.fromPlayerId, payment.amountPaise)}
                              toName={playerName(payment.toPlayerId)}
                            />
                          ))}
                          {session.courtPayments.map((payment) => (
                            <SettlementTransferRow
                              amountPaise={payment.amountPaise}
                              canManage={canManage}
                              fromName={playerName(payment.fromPlayerId)}
                              isPaid
                              key={payment.id}
                              onUndo={() => void handleUndoCourtPayment(session.id, payment.id)}
                              toName={playerName(payment.toPlayerId)}
                            />
                          ))}
                          {courtSuggestions.length === 0 && session.courtPayments.length === 0 && (
                            <div className="settled-note"><Check size={14} />Court shares settled.</div>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </section>
            );
          })}

          {partitionedPayments.unallocatedPayments.length > 0 && (
            <section className="settlement-session">
              <div className="settlement-session-heading">
                <div>
                  <h3>Other recorded payments</h3>
                  <span>Payments not tied to a single open session balance</span>
                </div>
              </div>
              <div className="split-transfer-list">
                {partitionedPayments.unallocatedPayments.map((payment) => (
                  <SettlementTransferRow
                    amountPaise={payment.amountPaise}
                    canManage={canManage}
                    fromName={playerName(payment.fromPlayerId)}
                    isPaid
                    key={payment.id}
                    onUndo={() => void handleUndoSettlement(payment.id)}
                    toName={playerName(payment.toPlayerId)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
        </>
      )}
    </>
  );
}
