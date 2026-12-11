"use client";

import { ArrowRight, Award, Check, Copy, Trash2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  formatPaise,
  formatSessionDate,
  splitCourtCost,
  type BadmintonSession,
} from "@/lib/finance";
import { calculateBettingTransactions, formatPairNames, type MatchRecord } from "@/lib/matches";
import type { Player } from "@/lib/players";
import {
  getCourtPaidByPlayer,
  getCourtSuggestions,
  getNetBettingSuggestions,
} from "@/lib/settlement";
import { calculateSessionMvp, summarizeMatchBetting } from "@/lib/statistics";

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
  const resultLabel = match.status === "in_progress"
    ? "In progress"
    : match.status === "abandoned"
      ? "Cancelled"
      : `${match.winningTeam === "A" ? pairA : pairB} won`;

  return (
    <details className="workflow-match-summary">
      <summary>
        <strong>Match {match.matchNumber}</strong>
        <span className={match.status === "completed" ? `summary-match-winner winner-${match.winningTeam?.toLowerCase()}` : ""}>
          {resultLabel}
        </span>
      </summary>
      <div className="workflow-match-summary-body">
        <p>{pairA} vs {pairB}</p>
        {match.bettingPairs.map((pair) => (
          <p key={pair.id}>{playerName(pair.playerAId)} vs {playerName(pair.playerBId)} · {formatPaise(pair.amountPaise)}</p>
        ))}
        {transactions.map((transaction) => (
          <p className="transaction-detail" key={`${transaction.fromPlayerId}-${transaction.toPlayerId}`}>
            {playerName(transaction.fromPlayerId)} → {playerName(transaction.toPlayerId)} · {formatPaise(transaction.amountPaise)}
          </p>
        ))}
      </div>
    </details>
  );
}

function SuggestedTransfers({
  title,
  payments,
  playerName,
}: {
  title: string;
  payments: Array<{ fromPlayerId: string; toPlayerId: string; amountPaise: number }>;
  playerName: (id: string) => string;
}) {
  if (payments.length === 0) return null;
  return (
    <div className="summary-suggestions">
      <div className="summary-suggestions-heading">
        <strong>{title}</strong>
        <span>Suggested · not paid</span>
      </div>
      {payments.map((payment) => (
        <div className="summary-transfer-row" key={`${payment.fromPlayerId}-${payment.toPlayerId}`}>
          <strong>{playerName(payment.fromPlayerId)}</strong>
          <span aria-label={`${playerName(payment.fromPlayerId)} pays ${playerName(payment.toPlayerId)}`} className="transfer-arrow" role="img">
            <ArrowRight aria-hidden="true" size={14} />
          </span>
          <strong>{playerName(payment.toPlayerId)}</strong>
          <b>{formatPaise(payment.amountPaise)}</b>
        </div>
      ))}
    </div>
  );
}

export default function SessionSummaryView({
  session,
  players,
  matches,
  footer,
  canDeleteSummary = false,
  onCopyCode,
  onDeleteSummary,
}: {
  session: BadmintonSession;
  players: Player[];
  matches: MatchRecord[];
  footer?: ReactNode;
  canDeleteSummary?: boolean;
  onCopyCode?: (code: string) => void;
  onDeleteSummary?: () => void;
}) {
  const [copiedCode, setCopiedCode] = useState(false);

  const playerMap = useMemo(
    () => new Map(players.map((player) => [player.id, player.name])),
    [players],
  );

  function playerName(id: string) {
    return playerMap.get(id) ?? "Removed player";
  }

  const orderedMatches = useMemo(
    () => [...matches].filter((match) => match.sessionId === session.id).sort((a, b) => a.matchNumber - b.matchNumber),
    [matches, session.id],
  );

  const completedMatchCount = useMemo(
    () => orderedMatches.filter((match) => match.status === "completed").length,
    [orderedMatches],
  );

  const attendingPlayers = useMemo(
    () => session.playerIds
      .map((id) => players.find((player) => player.id === id))
      .filter((player): player is Player => Boolean(player)),
    [players, session.playerIds],
  );

  const mvpResult = useMemo(
    () => calculateSessionMvp(session.playerIds, orderedMatches, (id) => playerMap.get(id) ?? "Removed player"),
    [orderedMatches, playerMap, session.playerIds],
  );

  const bettingStats = useMemo(() => summarizeMatchBetting(orderedMatches), [orderedMatches]);
  const courtShares = useMemo(
    () => (session.playerIds.length > 0 ? splitCourtCost(session.courtCostPaise, session.playerIds) : {}),
    [session.courtCostPaise, session.playerIds],
  );
  const courtSuggestions = useMemo(() => getCourtSuggestions([session]), [session]);
  const bettingSuggestions = useMemo(
    () => getNetBettingSuggestions(orderedMatches),
    [orderedMatches],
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

  const statusLabel = session.status === "completed"
    ? "Completed"
    : session.status === "active"
      ? "Live"
      : session.status === "cancelled"
        ? "Cancelled"
        : "Scheduled";

  return (
    <section className="workflow-panel session-summary-panel">
      <div className="workflow-panel-heading">
        <div>
          <p className="eyebrow">SESSION SUMMARY</p>
          <h2>{session.name}</h2>
          <p>{formatSessionDate(session.sessionDate)} · {session.startTime}–{session.endTime} · {completedMatchCount} match{completedMatchCount === 1 ? "" : "es"} · {session.playerIds.length} players</p>
        </div>
        <span className={`session-status status-${session.status}`}>{statusLabel}</span>
      </div>

      {session.summaryCode && (
        <div className="summary-share-bar">
          <div>
            <strong>Summary code</strong>
            <span>Use on the sign-in screen to view this summary.</span>
          </div>
          <div className="summary-share-controls">
            <code className="invite-code-pill">{session.summaryCode}</code>
            <button className="button button-secondary" onClick={handleCopySummaryCode} type="button">
              {copiedCode ? <Check size={14} /> : <Copy size={14} />}
              {copiedCode ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}

      <section className={`summary-mvp-card${mvpResult.winners.length > 0 ? " has-mvp" : ""}`}>
        <div className="summary-mvp-head">
          <span className="summary-mvp-badge">
            <Award size={15} />
            {mvpResult.winners.length > 1 ? "Shared Session MVP" : "Session MVP"}
          </span>
        </div>
        {mvpResult.winners.length > 0 ? (
          <div className="summary-mvp-winners">
            {mvpResult.winners.map((winner) => (
              <div className="summary-mvp-winner-row" key={winner.playerId}>
                <strong>{winner.name}</strong>
                <span>{winner.wins}W–{winner.losses}L · {winner.winPercentage.toFixed(0)}% win rate · {winner.matchesPlayed} played</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="summary-mvp-pending">
            <strong>MVP not decided – insufficient matches</strong>
            <span>Needs at least {mvpResult.eligibleMinimumMatches} completed matches by a player.</span>
          </div>
        )}
      </section>

      <div className="summary-match-list">
        <h3>Matches</h3>
        {orderedMatches.length === 0 ? (
          <p className="summary-empty">No matches were played in this session.</p>
        ) : (
          orderedMatches.map((match) => <SummaryMatchCard key={match.id} match={match} playerName={playerName} />)
        )}
      </div>

      <section className="summary-player-results">
        <div className="summary-section-heading">
          <h3>Player standings</h3>
          <span>Completed matches in this session</span>
        </div>
        <div className="summary-result-header">
          <span>Player</span>
          <span>Played</span>
          <span>W–L</span>
          <span>Win %</span>
        </div>
        {mvpResult.leaderboard.map((entry) => (
          <div className="summary-result-row" key={entry.playerId}>
            <strong>{entry.name}</strong>
            <span>{entry.matchesPlayed}</span>
            <span>{entry.wins}–{entry.losses}</span>
            <b>{entry.matchesPlayed > 0 ? `${entry.winPercentage.toFixed(0)}%` : "—"}</b>
          </div>
        ))}
      </section>

      <div className="summary-ledger-grid">
        <section>
          <div className="summary-section-heading">
            <h3>Match balances</h3>
            <span>Separate from court expenses</span>
          </div>
          {attendingPlayers.map((player) => {
            const wonPaise = bettingStats.wonByPlayer.get(player.id) ?? 0;
            const lostPaise = bettingStats.lostByPlayer.get(player.id) ?? 0;
            const net = bettingStats.netBalances.get(player.id) ?? 0;
            return (
              <div className="summary-balance-row" key={player.id}>
                <span>{player.name}</span>
                <small>Won {formatPaise(wonPaise)} · Lost {formatPaise(lostPaise)}</small>
                <strong className={net > 0 ? "receivable" : net < 0 ? "payable" : ""}>
                  {net > 0 ? "To receive " : net < 0 ? "To pay " : "Settled "}
                  {formatPaise(Math.abs(net))}
                </strong>
              </div>
            );
          })}
          <SuggestedTransfers title="Suggested match payments" payments={bettingSuggestions} playerName={playerName} />
        </section>

        <section>
          <div className="summary-section-heading">
            <h3>Court expenses</h3>
            <span>
              {session.status === "cancelled"
                ? "Cancelled · no court charges"
                : `${formatPaise(session.courtCostPaise)} booked by ${playerName(session.bookedByPlayerId)}`}
            </span>
          </div>
          {session.status !== "cancelled" && session.playerIds.map((playerId) => {
            const share = courtShares[playerId] ?? 0;
            const isBooker = playerId === session.bookedByPlayerId;
            const paid = isBooker ? share : getCourtPaidByPlayer(session, playerId);
            const due = isBooker ? 0 : Math.max(0, share - paid);
            return (
              <div className="summary-balance-row" key={playerId}>
                <span>{playerName(playerId)}</span>
                <small>Share {formatPaise(share)} · paid {formatPaise(paid)}{isBooker ? " upfront" : ""}</small>
                <strong className={due > 0 ? "payable" : "receivable"}>{due > 0 ? `To pay ${formatPaise(due)}` : "Settled"}</strong>
              </div>
            );
          })}
          <SuggestedTransfers title="Court reimbursements" payments={courtSuggestions} playerName={playerName} />
        </section>
      </div>

      {(footer || (canDeleteSummary && onDeleteSummary)) && (
        <div className={`workflow-actions${footer && canDeleteSummary && onDeleteSummary ? " split-actions" : ""}`}>
          {footer}
          {canDeleteSummary && onDeleteSummary && (
            <button className="button button-secondary delete-player-confirm" onClick={onDeleteSummary} type="button">
              <Trash2 size={14} />Delete summary
            </button>
          )}
        </div>
      )}
    </section>
  );
}
