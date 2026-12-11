"use client";

import { ArrowRight, Check, Copy } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import {
  formatPaise,
  formatSessionDate,
  splitCourtCost,
  type BadmintonSession,
} from "@/lib/finance";
import { calculateBettingTransactions, type MatchRecord } from "@/lib/matches";
import type { Player } from "@/lib/players";
import {
  getBalances,
  getCourtPaidByPlayer,
  getCourtSuggestions,
  getNetBettingSuggestions,
} from "@/lib/settlement";
import { calculatePlayerStatistics } from "@/lib/statistics";

export function SummaryMatchCard({
  match,
  playerName,
}: {
  match: MatchRecord;
  playerName: (id: string) => string;
}) {
  const transactions = calculateBettingTransactions(match);
  return (
    <details className="workflow-match-summary">
      <summary>
        <strong>Match {match.matchNumber}</strong>
        <span>{match.status === "in_progress" ? "In progress" : match.status === "abandoned" ? "Cancelled" : `Team ${match.winningTeam} won`}</span>
      </summary>
      <div className="workflow-match-summary-body">
        <p>Team A: {match.teamAPlayerIds.map(playerName).join(" + ")}</p>
        <p>Team B: {match.teamBPlayerIds.map(playerName).join(" + ")}</p>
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

export function SuggestedTransfers({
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
  onCopyCode,
}: {
  session: BadmintonSession;
  players: Player[];
  matches: MatchRecord[];
  footer?: ReactNode;
  onCopyCode?: (code: string) => void;
}) {
  const [copiedCode, setCopiedCode] = useState(false);

  const orderedMatches = useMemo(
    () => [...matches].filter((match) => match.sessionId === session.id).sort((a, b) => a.matchNumber - b.matchNumber),
    [matches, session.id],
  );

  const attendingPlayers = useMemo(
    () => session.playerIds
      .map((id) => players.find((player) => player.id === id))
      .filter((player): player is Player => Boolean(player)),
    [players, session.playerIds],
  );

  const transactions = useMemo(
    () => orderedMatches.flatMap((match) => calculateBettingTransactions(match)),
    [orderedMatches],
  );
  const bettingBalances = useMemo(() => getBalances(transactions), [transactions]);
  const courtShares = useMemo(
    () => (session.playerIds.length > 0 ? splitCourtCost(session.courtCostPaise, session.playerIds) : {}),
    [session.courtCostPaise, session.playerIds],
  );
  const courtSuggestions = useMemo(() => getCourtSuggestions([session]), [session]);
  const bettingSuggestions = useMemo(() => getNetBettingSuggestions(orderedMatches), [orderedMatches]);

  function playerName(id: string) {
    return players.find((player) => player.id === id)?.name ?? "Removed player";
  }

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
          <p>{formatSessionDate(session.sessionDate)} · {session.startTime}–{session.endTime} · {orderedMatches.length} matches · {session.playerIds.length} players</p>
        </div>
        <span className={`session-status status-${session.status}`}>{statusLabel}</span>
      </div>

      {session.summaryCode && (
        <div className="summary-share-bar">
          <div>
            <strong>Session view code</strong>
            <span>Anyone can enter this code on the sign-in page to view this summary.</span>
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

      <div className="summary-match-list">
        <h3>Match results and payments</h3>
        {orderedMatches.length === 0 ? (
          <p className="summary-empty">No matches have been played in this session.</p>
        ) : (
          orderedMatches.map((match) => <SummaryMatchCard key={match.id} match={match} playerName={playerName} />)
        )}
      </div>

      <section className="summary-player-results">
        <div className="summary-section-heading">
          <h3>Player results</h3>
          <span>Completed matches only · skill ratings stay manual</span>
        </div>
        <div className="summary-result-header">
          <span>Player</span>
          <span>Skill</span>
          <span>W–L</span>
          <span>Win rate</span>
        </div>
        {attendingPlayers.map((player) => {
          const stats = calculatePlayerStatistics(player.id, orderedMatches, [session], []);
          return (
            <div className="summary-result-row" key={player.id}>
              <strong>{player.name}</strong>
              <span>{player.skillRating}/5</span>
              <span>{stats.wins}–{stats.losses}</span>
              <b>{stats.winPercentage.toFixed(0)}%</b>
            </div>
          );
        })}
      </section>

      <div className="summary-ledger-grid">
        <section>
          <div className="summary-section-heading">
            <h3>Match balances</h3>
            <span>Separate from court expenses</span>
          </div>
          {attendingPlayers.map((player) => {
            const stats = calculatePlayerStatistics(player.id, orderedMatches, [], []);
            const net = bettingBalances.get(player.id) ?? 0;
            return (
              <div className="summary-balance-row" key={player.id}>
                <span>{player.name}</span>
                <small>Won {formatPaise(stats.bettingWonPaise)} · Lost {formatPaise(stats.bettingLostPaise)}</small>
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

      {footer && <div className="workflow-actions">{footer}</div>}
    </section>
  );
}
