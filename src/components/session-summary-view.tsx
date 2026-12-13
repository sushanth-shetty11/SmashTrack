"use client";

import { Check, Copy, Crown, Share2, Trash2 } from "lucide-react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import SettlementTransferRow from "@/components/settlement-transfer-row";
import { BanterStrip } from "@/components/banter-card";
import { getBanterEnabled, pickMvpBanter, subscribeBanter } from "@/lib/memes";
import {
  formatPaise,
  formatSessionDate,
  splitCourtCost,
  type BadmintonSession,
} from "@/lib/finance";
import { calculateBettingTransactions, formatPairNames, getMatchFormat, getMatchStakePerPlayerPaise, type MatchRecord } from "@/lib/matches";
import type { Player } from "@/lib/players";
import {
  getBettingBalances,
  getCombinedSuggestions,
  getCourtSuggestions,
  getNetBettingSuggestions,
  type BettingPayment,
} from "@/lib/settlement";
import { calculateSessionMvp, summarizeMatchBetting } from "@/lib/statistics";

/** Counts a rupee amount (given in paise) up from zero the first time it appears. */
function CountUpMoney({ paise, signed = false }: { paise: number; signed?: boolean }) {
  const value = useMotionValue(0);
  const text = useTransform(value, (v) => {
    const whole = Math.round(v / 100) * 100;
    const sign = signed ? (paise > 0 ? "+" : paise < 0 ? "-" : "") : "";
    return `${sign}${formatPaise(Math.abs(whole))}`;
  });
  useEffect(() => {
    const controls = animate(value, Math.abs(paise), { delay: 0.3, duration: 0.8, ease: [0.22, 1, 0.36, 1] });
    return () => controls.stop();
  }, [paise, value]);
  return <motion.span>{text}</motion.span>;
}

const riseIn = (delay: number) => ({
  animate: { opacity: 1, y: 0 },
  initial: { opacity: 0, y: 14 },
  transition: { delay, duration: 0.45, ease: [0.22, 1, 0.36, 1] as const },
});

export function SummaryMatchCard({
  match,
  playerName,
}: {
  match: MatchRecord;
  playerName: (id: string) => string;
}) {
  const transactions = calculateBettingTransactions(match);
  const pairA = formatPairNames(match.teamAPlayerIds, playerName);
  const pairB = formatPairNames(match.teamBPlayerIds, playerName);
  const format = getMatchFormat(match);
  const stake = getMatchStakePerPlayerPaise(match);
  const resultLabel = match.status === "in_progress"
    ? "In progress"
    : match.status === "abandoned"
      ? "Cancelled"
      : `${match.winningTeam === "A" ? pairA : pairB} won`;

  return (
    <details className="workflow-match-summary">
      <summary>
        <strong>Match #{match.matchNumber} · {format}</strong>
        <span className={match.status === "completed" ? `summary-match-winner winner-${match.winningTeam?.toLowerCase()}` : ""}>
          {resultLabel}
        </span>
      </summary>
      <div className="workflow-match-summary-body">
        <p>{pairA} vs {pairB} · {formatPaise(stake)}/player</p>
        {transactions.map((transaction) => (
          <p className="transaction-detail" key={`${transaction.fromPlayerId}-${transaction.toPlayerId}`}>
            {playerName(transaction.fromPlayerId)} → {playerName(transaction.toPlayerId)} · {formatPaise(transaction.amountPaise)}
          </p>
        ))}
      </div>
    </details>
  );
}

export default function SessionSummaryView({
  session,
  players,
  matches,
  bettingPayments = [],
  canDeleteSummary = false,
  canManage = false,
  onCopyCode,
  onDeleteSummary,
  onRecordCourtPayment,
  onUndoCourtPayment,
  onRecordSettlement,
  onUndoSettlement,
}: {
  session: BadmintonSession;
  players: Player[];
  matches: MatchRecord[];
  bettingPayments?: BettingPayment[];
  canDeleteSummary?: boolean;
  canManage?: boolean;
  onCopyCode?: (code: string) => void;
  onDeleteSummary?: () => void;
  onRecordCourtPayment?: (sessionId: string, fromPlayerId: string, amountPaise: number) => boolean | Promise<boolean>;
  onUndoCourtPayment?: (sessionId: string, paymentId: string) => boolean | Promise<boolean>;
  onRecordSettlement?: (fromPlayerId: string, toPlayerId: string, amountPaise: number, settlementType: "betting" | "combined") => boolean | Promise<boolean>;
  onUndoSettlement?: (settlementId: string) => boolean | Promise<boolean>;
}) {
  const [copiedCode, setCopiedCode] = useState(false);
  // Court fees stay separate by default; toggle ON to see combined "who pays whom".
  const [includeCourtFees, setIncludeCourtFees] = useState(false);
  const banterOn = useSyncExternalStore(subscribeBanter, getBanterEnabled, () => true);

  const playerMap = useMemo(
    () => new Map(players.map((player) => [player.id, player])),
    [players],
  );

  function playerName(id: string) {
    return playerMap.get(id)?.name ?? "Removed player";
  }

  const orderedMatches = useMemo(
    () => [...matches].filter((match) => match.sessionId === session.id).sort((a, b) => a.matchNumber - b.matchNumber),
    [matches, session.id],
  );

  const completedMatchCount = useMemo(
    () => orderedMatches.filter((match) => match.status === "completed").length,
    [orderedMatches],
  );

  const mvpResult = useMemo(
    () => calculateSessionMvp(session.playerIds, orderedMatches, (id) => playerMap.get(id)?.name ?? "Removed player"),
    [orderedMatches, playerMap, session.playerIds],
  );

  const bettingStats = useMemo(() => summarizeMatchBetting(orderedMatches), [orderedMatches]);
  const courtShares = useMemo(
    () => (session.playerIds.length > 0 ? splitCourtCost(session.courtCostPaise, session.playerIds) : {}),
    [session.courtCostPaise, session.playerIds],
  );

  // Scope settlements to players participating in this session so summary split shows clean per-session status.
  const sessionParticipantSet = useMemo(() => new Set(session.playerIds), [session.playerIds]);
  const sessionScopedPayments = useMemo(
    () => bettingPayments.filter(
      (payment) => sessionParticipantSet.has(payment.fromPlayerId) && sessionParticipantSet.has(payment.toPlayerId),
    ),
    [bettingPayments, sessionParticipantSet],
  );

  const bettingSuggestions = useMemo(
    () => getNetBettingSuggestions(orderedMatches, sessionScopedPayments),
    [orderedMatches, sessionScopedPayments],
  );
  const courtSuggestions = useMemo(() => getCourtSuggestions([session]), [session]);
  const combinedSuggestions = useMemo(
    () => getCombinedSuggestions(session.status === "cancelled" ? [] : [session], orderedMatches, sessionScopedPayments),
    [orderedMatches, session, sessionScopedPayments],
  );

  const sessionBettingBalances = useMemo(
    () => getBettingBalances(orderedMatches, sessionScopedPayments),
    [orderedMatches, sessionScopedPayments],
  );

  async function handleCopySummaryCode() {
    if (!session.summaryCode) return;
    try {
      await navigator.clipboard.writeText(session.summaryCode);
      setCopiedCode(true);
      onCopyCode?.(session.summaryCode);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      onCopyCode?.(session.summaryCode);
    }
  }

  async function handleShareSplit() {
    const activeRows = includeCourtFees ? combinedSuggestions : bettingSuggestions;
    const header = `${session.name} (${formatSessionDate(session.sessionDate)})`;
    const lines = [
      header,
      `Matches: ${completedMatchCount} · Court: ${formatPaise(session.courtCostPaise)}`,
      "",
      includeCourtFees ? "Combined split (Bets + Court):" : "Match bets split:",
      ...(activeRows.length > 0
        ? activeRows.map((p) => `• ${playerName(p.fromPlayerId)} → ${playerName(p.toPlayerId)}: ${formatPaise(p.amountPaise)}`)
        : ["• All settled"]),
    ];
    if (!includeCourtFees && courtSuggestions.length > 0) {
      lines.push("", `Court shares (${playerName(session.bookedByPlayerId)}):`);
      for (const p of courtSuggestions) {
        lines.push(`• ${playerName(p.fromPlayerId)} → ${playerName(p.toPlayerId)}: ${formatPaise(p.amountPaise)}`);
      }
    }
    const text = lines.join("\n");
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: header, text });
        return;
      }
    } catch {
      // Fallback to clipboard if share sheet is dismissed
    }
    try {
      await navigator.clipboard.writeText(text);
      onCopyCode?.("Split copied");
    } catch {
      // Ignore clipboard failure
    }
  }

  const activeCombinedRecorded = sessionScopedPayments.filter((p) => p.settlementType === "combined");
  const activeBettingRecorded = sessionScopedPayments.filter((p) => p.settlementType !== "combined");
  // A three-way "MVP" says nothing, so badges only show for a clear winner or a pair.
  const mvpIds = new Set(mvpResult.winners.length <= 2 ? mvpResult.winners.map((winner) => winner.playerId) : []);
  const perPlayerCourt = courtShares[session.bookedByPlayerId] ?? 0;
  const isCancelled = session.status === "cancelled";

  type Row = { key: string; from: string; to: string; amount: number; onPay?: () => void; paymentId?: string; onUndo?: () => void };
  function transferList(pending: Row[], paid: Row[], emptyText: string) {
    if (pending.length === 0 && paid.length === 0) {
      return <div className="settled-note"><Check size={14} />{emptyText}</div>;
    }
    return (
      <div className="split-transfer-list">
        {pending.map((row) => (
          <SettlementTransferRow
            amountPaise={row.amount}
            canManage={canManage && Boolean(row.onPay)}
            fromName={playerName(row.from)}
            key={row.key}
            onMarkPaid={row.onPay}
            toName={playerName(row.to)}
          />
        ))}
        {paid.map((row) => (
          <SettlementTransferRow
            amountPaise={row.amount}
            canManage={canManage && Boolean(row.onUndo)}
            fromName={playerName(row.from)}
            isPaid
            key={row.key}
            onUndo={row.onUndo}
            toName={playerName(row.to)}
          />
        ))}
      </div>
    );
  }

  const bettingPending: Row[] = bettingSuggestions.map((p) => ({
    key: `${p.fromPlayerId}-${p.toPlayerId}`,
    from: p.fromPlayerId,
    to: p.toPlayerId,
    amount: p.amountPaise,
    onPay: onRecordSettlement ? () => void onRecordSettlement(p.fromPlayerId, p.toPlayerId, p.amountPaise, "betting") : undefined,
  }));
  const bettingPaid: Row[] = activeBettingRecorded.map((p) => ({
    key: p.id,
    from: p.fromPlayerId,
    to: p.toPlayerId,
    amount: p.amountPaise,
    onUndo: onUndoSettlement ? () => void onUndoSettlement(p.id) : undefined,
  }));
  const courtPending: Row[] = courtSuggestions.map((p) => ({
    key: `${p.fromPlayerId}-${p.toPlayerId}`,
    from: p.fromPlayerId,
    to: p.toPlayerId,
    amount: p.amountPaise,
    onPay: onRecordCourtPayment ? () => void onRecordCourtPayment(session.id, p.fromPlayerId, p.amountPaise) : undefined,
  }));
  const courtPaid: Row[] = session.courtPayments.map((p) => ({
    key: p.id,
    from: p.fromPlayerId,
    to: p.toPlayerId,
    amount: p.amountPaise,
    onUndo: onUndoCourtPayment ? () => void onUndoCourtPayment(session.id, p.id) : undefined,
  }));
  const combinedPending: Row[] = combinedSuggestions.map((p) => ({
    key: `${p.fromPlayerId}-${p.toPlayerId}`,
    from: p.fromPlayerId,
    to: p.toPlayerId,
    amount: p.amountPaise,
    onPay: onRecordSettlement ? () => void onRecordSettlement(p.fromPlayerId, p.toPlayerId, p.amountPaise, "combined") : undefined,
  }));
  const combinedPaid: Row[] = activeCombinedRecorded.map((p) => ({
    key: p.id,
    from: p.fromPlayerId,
    to: p.toPlayerId,
    amount: p.amountPaise,
    onUndo: onUndoSettlement ? () => void onUndoSettlement(p.id) : undefined,
  }));

  const showCombined = includeCourtFees && !isCancelled;
  const pendingCount = showCombined ? combinedPending.length : bettingPending.length + (isCancelled ? 0 : courtPending.length);
  const paidCount = showCombined ? combinedPaid.length : bettingPaid.length + (isCancelled ? 0 : courtPaid.length);

  return (
    <section className="workflow-panel session-summary-panel ss">
      <motion.header className="ss-hero" {...riseIn(0)}>
        <div className="ss-hero-top">
          <div>
            <h2>{session.name}</h2>
            <p>{formatSessionDate(session.sessionDate)} · {session.startTime}–{session.endTime}</p>
          </div>
        </div>
        <dl className="ss-stats">
          <div><dt>Matches</dt><dd>{completedMatchCount}</dd></div>
          <div><dt>Players</dt><dd>{session.playerIds.length}</dd></div>
          <div><dt>Court</dt><dd>{formatPaise(session.courtCostPaise)}</dd></div>
        </dl>
        {session.summaryCode && (
          <button className="ss-code" onClick={handleCopySummaryCode} title="Copy the read-only summary code" type="button">
            <span>Share code</span>
            <code>{session.summaryCode}</code>
            {copiedCode ? <Check size={14} /> : <Copy size={14} />}
          </button>
        )}
      </motion.header>

      {banterOn && mvpIds.size > 0 && (
        <BanterStrip
          pick={pickMvpBanter(
            mvpResult.leaderboard.filter((entry) => mvpIds.has(entry.playerId)).map((entry) => entry.name).join(" & "),
            mvpIds.size > 1,
          )}
        />
      )}

      <motion.section className="ss-block" aria-label="Standings" {...riseIn(0.1)}>
        <div className="ss-block-head">
          <h3>Standings</h3>
          <span>
            {mvpResult.winners.length === 0
              ? (banterOn ? `Innu ${mvpResult.eligibleMinimumMatches}+ matches aagbeku` : `MVP needs ${mvpResult.eligibleMinimumMatches}+ matches`)
              : mvpIds.size === 0
                ? (banterOn ? "Full tight fight — MVP yaarilla!" : "Too close for an MVP")
                : (banterOn ? "Nanu Naane, Yavaglu Naane · Win rate" : "Ranked by win rate")}
          </span>
        </div>
        <ol className="ss-standings">
          {mvpResult.leaderboard.map((entry, index) => {
            const net = bettingStats.netBalances.get(entry.playerId) ?? 0;
            return (
              <motion.li
                animate={{ opacity: 1, x: 0 }}
                className={mvpIds.has(entry.playerId) ? "is-mvp" : ""}
                initial={{ opacity: 0, x: -12 }}
                key={entry.playerId}
                transition={{ delay: 0.2 + index * 0.06, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              >
                <span className="ss-rank">{index + 1}</span>
                <span className="ss-player">
                  <strong>
                    {entry.name}
                    {mvpIds.has(entry.playerId) && <em className="ss-mvp"><Crown size={11} />MVP</em>}
                  </strong>
                  <small>{entry.matchesPlayed} played · {entry.wins}W–{entry.matchesPlayed - entry.wins}L</small>
                </span>
                <b className={`ss-net ${net > 0 ? "is-getting" : net < 0 ? "is-giving" : ""}`}>
                  <CountUpMoney paise={net} signed />
                </b>
              </motion.li>
            );
          })}
        </ol>
      </motion.section>

      <motion.section className="ss-block" aria-label="Settle up" {...riseIn(0.2)}>
        <div className="ss-block-head">
          <h3>Settle up</h3>
          <button className="flat-text-action share-split-btn" onClick={() => void handleShareSplit()} type="button">
            <Share2 size={13} />Share
          </button>
        </div>

        {!isCancelled && (
          <div className="split-mode-segmented" role="tablist" aria-label="Split calculation mode">
            {([false, true] as const).map((combined) => (
              <button
                aria-selected={includeCourtFees === combined}
                className={`split-mode-btn${includeCourtFees === combined ? " is-active" : ""}`}
                key={String(combined)}
                onClick={() => setIncludeCourtFees(combined)}
                role="tab"
                type="button"
              >
                {includeCourtFees === combined && (
                  <motion.span
                    className="split-mode-pill"
                    layoutId={`summary-split-${session.id}`}
                    transition={{ damping: 30, stiffness: 420, type: "spring" }}
                  />
                )}
                <span>{combined ? "Combined" : "Separate"}</span>
              </button>
            ))}
          </div>
        )}

        <p className="ss-note">
          {paidCount + pendingCount === 0
            ? "Nothing to settle."
            : `${paidCount} of ${paidCount + pendingCount} paid`}
          {!isCancelled && ` · Court ${formatPaise(session.courtCostPaise)} (${formatPaise(perPlayerCourt)} each) paid by ${playerName(session.bookedByPlayerId)}`}
        </p>

        {showCombined ? (
          transferList(combinedPending, combinedPaid, "Everything is settled.")
        ) : (
          <>
            <h4 className="ss-sub">Match bets</h4>
            {transferList(
              bettingPending,
              bettingPaid,
              [...sessionBettingBalances.values()].every((v) => v === 0) ? "All match bets settled." : "No transfers needed.",
            )}
            {!isCancelled && (
              <>
                <h4 className="ss-sub">Court fee</h4>
                {transferList(courtPending, courtPaid, "No court fees owed.")}
              </>
            )}
          </>
        )}
      </motion.section>

      <details className="summary-match-list ss-block">
        <summary><h3>Matches played ({orderedMatches.length})</h3></summary>
        {orderedMatches.length === 0 ? (
          <p className="summary-empty">No matches were played in this session.</p>
        ) : (
          orderedMatches.map((match) => <SummaryMatchCard key={match.id} match={match} playerName={playerName} />)
        )}
      </details>

      {canDeleteSummary && onDeleteSummary && (
        <button className="ss-delete" onClick={onDeleteSummary} type="button">
          <Trash2 size={14} />Delete this summary
        </button>
      )}
    </section>
  );
}
