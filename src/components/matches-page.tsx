"use client";

import { ArrowRight, ClipboardList, X } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import EmptyState from "@/components/empty-state";
import ConfirmDialog from "@/components/confirm-dialog";
import { getBanterEnabled, subscribeBanter } from "@/lib/memes";
import type { ToastTone } from "@/hooks/use-toast";
import { formatPaise, type BadmintonSession } from "@/lib/finance";
import { calculateBettingTransactions, formatPairNames, type MatchRecord } from "@/lib/matches";
import type { Player } from "@/lib/players";

const matchTimestampFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default function MatchesPage({
  canManage,
  matches,
  players,
  sessions,
  onGoToSessions,
  onUpdateMatch,
  onDeleteMatch,
  onNotify,
}: {
  canManage: boolean;
  matches: MatchRecord[];
  players: Player[];
  sessions: BadmintonSession[];
  onGoToSessions: () => void;
  onUpdateMatch: (match: MatchRecord) => boolean | Promise<boolean>;
  onDeleteMatch: (matchId: string) => boolean | Promise<boolean>;
  onNotify: (message: string, tone?: ToastTone) => void;
}) {
  const [filterSessionId, setFilterSessionId] = useState("all");
  const [filterPlayerId, setFilterPlayerId] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterDate, setFilterDate] = useState("");
  const [error, setError] = useState("");
  const banterOn = useSyncExternalStore(subscribeBanter, getBanterEnabled, () => true);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: "correct"; match: MatchRecord; winningTeam: "A" | "B" }
    | { kind: "delete"; match: MatchRecord }
    | { kind: "cancel"; match: MatchRecord }
    | null
  >(null);

  const sessionById = useMemo(
    () => new Map(sessions.map((session) => [session.id, session])),
    [sessions],
  );
  const playerMap = useMemo(
    () => new Map(players.map((player) => [player.id, player.name])),
    [players],
  );

  function playerName(id: string) {
    return playerMap.get(id) ?? "Removed player";
  }

  function sessionName(id: string) {
    return sessionById.get(id)?.name ?? "Session removed";
  }

  function teamNames(ids: readonly string[]) {
    return formatPairNames(ids, playerName);
  }

  const filteredMatches = useMemo(() => [...matches]
    .filter((match) => filterSessionId === "all" || match.sessionId === filterSessionId)
    .filter((match) => filterStatus === "all" || match.status === filterStatus)
    .filter((match) => {
      if (!filterDate) return true;
      const matchDate = sessionById.get(match.sessionId)?.sessionDate ?? new Date(match.createdAt).toLocaleDateString("en-CA");
      return matchDate === filterDate;
    })
    .filter((match) => filterPlayerId === "all" || [...match.teamAPlayerIds, ...match.teamBPlayerIds].includes(filterPlayerId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  [filterDate, filterPlayerId, filterSessionId, filterStatus, matches, sessionById]);

  function winningTeamLabel(match: MatchRecord, side: "A" | "B") {
    return teamNames(side === "A" ? match.teamAPlayerIds : match.teamBPlayerIds);
  }

  function requestCorrectWinner(match: MatchRecord, winningTeam: "A" | "B") {
    if (!canManage || match.status === "in_progress" || match.winningTeam === winningTeam) return;
    setConfirmAction({ kind: "correct", match, winningTeam });
  }

  function requestCancelLiveMatch(match: MatchRecord) {
    if (!canManage || match.status !== "in_progress") return;
    setConfirmAction({ kind: "cancel", match });
  }

  async function handleConfirm() {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);

    if (action.kind === "correct") {
      const ok = await onUpdateMatch({
        ...action.match,
        winningTeam: action.winningTeam,
        status: "completed",
        updatedAt: new Date().toISOString(),
      });
      if (!ok) {
        setError("The corrected result could not be saved.");
      } else {
        setError("");
        onNotify(`Match #${action.match.matchNumber} updated: ${winningTeamLabel(action.match, action.winningTeam)} won.`);
      }
      return;
    }

    if (action.kind === "cancel") {
      const ok = await onUpdateMatch({
        ...action.match,
        winningTeam: null,
        status: "abandoned",
        updatedAt: new Date().toISOString(),
      });
      if (!ok) {
        setError("The live match could not be cancelled.");
      } else {
        setError("");
        onNotify(`Cancelled live match #${action.match.matchNumber}.`, "info");
      }
      return;
    }

    if (!(await onDeleteMatch(action.match.id))) {
      setError("The match could not be deleted.");
    } else {
      setError("");
      onNotify(`Deleted match #${action.match.matchNumber}.`, "info");
    }
  }

  const openSessions = sessions.filter((session) => session.status === "scheduled" || session.status === "active");

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">SESSION MATCH HISTORY</p>
          <h1>MATCHES</h1>
          <p>Results, saved pairings, and individual match payments.</p>
        </div>
        <button className="button button-primary" onClick={onGoToSessions} type="button">Open sessions<ArrowRight size={14} /></button>
      </div>

      <section className="match-session-cta">
        <div>
          <span className="quick-icon"><ClipboardList size={17} /></span>
          <div><h2>Matches belong to a session</h2><p>Confirm attendance and teams inside the session workflow before starting each match.</p></div>
        </div>
        <button className="button button-secondary" onClick={onGoToSessions} type="button">
          {openSessions.length ? `Continue session${openSessions.length > 1 ? "s" : ""}` : "Create a session"}
          <ArrowRight size={14} />
        </button>
      </section>

      {error && <p className="form-error" role="alert">{error}</p>}

      <section className="match-history-panel">
        <div className="history-panel-heading"><div><h2>MATCH HISTORY</h2><p>{matches.length} match{matches.length === 1 ? "" : "es"} across all sessions</p></div></div>
        <div className="history-filter-row">
          <label><span>Session</span><select onChange={(event) => setFilterSessionId(event.target.value)} value={filterSessionId}><option value="all">All sessions</option>{sessions.map((session) => <option key={session.id} value={session.id}>{session.name}</option>)}</select></label>
          <label><span>Player</span><select onChange={(event) => setFilterPlayerId(event.target.value)} value={filterPlayerId}><option value="all">All players</option>{players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
          <label>
            <span>Status</span>
            <select onChange={(event) => setFilterStatus(event.target.value)} value={filterStatus}>
              <option value="all">Any status</option>
              <option value="completed">Completed</option>
              <option value="abandoned">Abandoned</option>
              <option value="in_progress">In progress</option>
            </select>
          </label>
          <label><span>Date</span><input onChange={(event) => setFilterDate(event.target.value)} type="date" value={filterDate} /></label>
        </div>

        {filteredMatches.length === 0 ? (
          <EmptyState
            description={banterOn ? "Innu shuru aagilla — Thika muchkond match aadona banni!" : "Finished matches appear here with scores and who won the bet."}
            icon={ClipboardList}
            title="No matches found"
          >
            <button className="button button-secondary" onClick={onGoToSessions} type="button">Open sessions<ArrowRight size={14} /></button>
          </EmptyState>
        ) : (
          <div className="match-history-list">
            {filteredMatches.map((match) => {
              const transactions = calculateBettingTransactions(match);
              const teamAName = teamNames(match.teamAPlayerIds);
              const teamBName = teamNames(match.teamBPlayerIds);
              const resultLabel = match.status === "in_progress"
                ? "Live"
                : match.status === "abandoned"
                  ? "Cancelled"
                  : `${match.winningTeam === "A" ? teamAName : teamBName} won`;
              const oppositeSide: "A" | "B" = match.winningTeam === "A" ? "B" : "A";
              return (
                <details className="match-history-item" key={match.id}>
                  <summary>
                    <span className="history-match-number">#{match.matchNumber}</span>
                    <span className="history-match-teams">
                      <strong>{match.teamAPlayerIds.map(playerName).join(" & ")}</strong>
                      <span>vs</span>
                      <strong>{match.teamBPlayerIds.map(playerName).join(" & ")}</strong>
                    </span>
                    <span className={`history-winner${match.status === "abandoned" ? " abandoned" : match.status === "in_progress" ? " in-progress" : ` winner-${match.winningTeam?.toLowerCase()}`}`}>{resultLabel}</span>
                    <span className="history-session-name">{sessionName(match.sessionId)}</span>
                  </summary>
                  <div className="history-expanded">
                    <div className="history-meta">
                      <span>{matchTimestampFormatter.format(new Date(match.createdAt))} · {sessionName(match.sessionId)}</span>
                      <span>{transactions.length} payouts</span>
                    </div>
                    <div className="history-pairs">
                      {match.bettingPairs.map((pair) => {
                        const transaction = transactions.find((item) =>
                          (item.fromPlayerId === pair.playerAId && item.toPlayerId === pair.playerBId)
                          || (item.fromPlayerId === pair.playerBId && item.toPlayerId === pair.playerAId));
                        return (
                          <div className="history-pair" key={pair.id}>
                            <span>{playerName(pair.playerAId)} vs {playerName(pair.playerBId)}</span>
                            <strong>{formatPaise(pair.amountPaise)}</strong>
                            {transaction ? (
                              <small className="transfer-copy" aria-label={`${playerName(transaction.fromPlayerId)} pays ${playerName(transaction.toPlayerId)}`}>
                                {playerName(transaction.fromPlayerId)} → {playerName(transaction.toPlayerId)}
                              </small>
                            ) : (
                              <small>{match.status === "in_progress" ? "Result not recorded" : "No payment created"}</small>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div className="history-actions">
                      <span>Transactions are derived from these saved pairs.</span>
                      {canManage && match.status === "abandoned" && (
                        <>
                          <button className="text-action" onClick={() => requestCorrectWinner(match, "A")} type="button">{teamAName} won</button>
                          <button className="text-action" onClick={() => requestCorrectWinner(match, "B")} type="button">{teamBName} won</button>
                        </>
                      )}
                      {canManage && match.status === "completed" && (
                        <button className="text-action" onClick={() => requestCorrectWinner(match, oppositeSide)} type="button">
                          Switch to {winningTeamLabel(match, oppositeSide)}
                        </button>
                      )}
                      {canManage && match.status === "in_progress" && (
                        <button className="text-action danger-action" onClick={() => requestCancelLiveMatch(match)} type="button"><X size={12} />Cancel live match</button>
                      )}
                      {canManage && match.status !== "in_progress" && (
                        <button className="text-action danger-action" onClick={() => setConfirmAction({ kind: "delete", match })} type="button"><X size={12} />Delete</button>
                      )}
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        confirmLabel={confirmAction?.kind === "delete"
          ? "Delete match"
          : confirmAction?.kind === "cancel"
            ? "Cancel match"
            : `Save ${confirmAction ? winningTeamLabel(confirmAction.match, confirmAction.winningTeam) : ""}`}
        description={
          confirmAction?.kind === "delete"
            ? `Delete match #${confirmAction.match.matchNumber}? Player counts, MVP stats, and match payments will recalculate automatically.`
            : confirmAction?.kind === "cancel"
              ? `Cancel live match #${confirmAction.match.matchNumber} without payouts?`
              : `Save ${confirmAction ? winningTeamLabel(confirmAction.match, confirmAction.winningTeam) : ""} as the winner of match #${confirmAction?.match.matchNumber ?? ""}? Standings and payments will recalculate.`
        }
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleConfirm}
        open={confirmAction !== null}
        title={confirmAction?.kind === "delete" ? "Delete this match?" : confirmAction?.kind === "cancel" ? "Cancel live match?" : "Update match winner?"}
        tone={confirmAction?.kind === "delete" || confirmAction?.kind === "cancel" ? "danger" : "primary"}
      />
    </>
  );
}
