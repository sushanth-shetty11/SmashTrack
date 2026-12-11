"use client";

import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Dices,
  Eye,
  Pencil,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  UsersRound,
} from "lucide-react";
import { useMemo, useState } from "react";
import ConfirmDialog from "@/components/confirm-dialog";
import PlayerSelect from "@/components/player-select";
import SessionSummaryView, { SummaryMatchCard } from "@/components/session-summary-view";
import type { ToastTone } from "@/hooks/use-toast";
import {
  formatPaise,
  formatSessionDate,
  paiseToRupeeInput,
  parseRupeesToPaise,
  type BadmintonSession,
  type SessionWorkflowStep,
} from "@/lib/finance";
import {
  buildMatchupKey,
  calculateBettingTransactions,
  formatPairNames,
  generateRandomTeams,
  getSessionMatchCounts,
  suggestFairTeams,
  type MatchRecord,
} from "@/lib/matches";
import { getPlayerInitials, type Player } from "@/lib/players";
import { getBalances } from "@/lib/settlement";

const workflowProgress: { step: SessionWorkflowStep; label: string }[] = [
  { step: "players", label: "Players" },
  { step: "teams", label: "Teams" },
  { step: "match_setup", label: "Match" },
  { step: "result", label: "Result" },
  { step: "next_match", label: "Next / End" },
  { step: "summary", label: "Summary" },
];

export default function SessionWorkflow({
  canManage = true,
  session,
  players,
  matches,
  onBack,
  onAddPlayer,
  onEditPlayer,
  onRequestDeletePlayer,
  onUpdateSession,
  onStartMatch,
  onResolveMatch,
  onEndSession,
  onDeleteSummary,
  onNotify,
}: {
  canManage?: boolean;
  session: BadmintonSession;
  players: Player[];
  matches: MatchRecord[];
  onBack: () => void;
  onAddPlayer: () => void;
  onEditPlayer: (player: Player) => void;
  onRequestDeletePlayer: (player: Player) => void;
  onUpdateSession: (session: BadmintonSession) => boolean | Promise<boolean>;
  onStartMatch: (sessionId: string, match: MatchRecord) => boolean | Promise<boolean>;
  onResolveMatch: (sessionId: string, match: MatchRecord) => boolean | Promise<boolean>;
  onEndSession: (sessionId: string) => boolean | Promise<boolean>;
  onDeleteSummary: (sessionId: string) => boolean | Promise<boolean>;
  onNotify: (message: string, tone?: ToastTone) => void;
}) {
  const [betAmount, setBetAmount] = useState(() => paiseToRupeeInput(session.draftBettingPairs[0]?.amountPaise ?? session.defaultBetPaise));
  const [error, setError] = useState("");
  const [endConfirmationOpen, setEndConfirmationOpen] = useState(false);
  const [deleteSummaryOpen, setDeleteSummaryOpen] = useState(false);
  const [avoidMatchupKey, setAvoidMatchupKey] = useState<string | null>(null);

  const playerMap = useMemo(
    () => new Map(players.map((player) => [player.id, player])),
    [players],
  );

  function playerName(id: string) {
    return playerMap.get(id)?.name ?? "Removed player";
  }

  const sessionMatches = useMemo(
    () => matches.filter((match) => match.sessionId === session.id).sort((a, b) => a.matchNumber - b.matchNumber),
    [matches, session.id],
  );
  const completedCount = useMemo(
    () => sessionMatches.filter((match) => match.status === "completed").length,
    [sessionMatches],
  );
  const attendingPlayers = useMemo(
    () => session.playerIds
      .map((id) => playerMap.get(id))
      .filter((player): player is Player => Boolean(player)),
    [playerMap, session.playerIds],
  );
  const activeAttendees = useMemo(
    () => attendingPlayers.filter((player) => player.isActive),
    [attendingPlayers],
  );

  const matchCounts = useMemo(
    () => getSessionMatchCounts(session.playerIds, sessionMatches),
    [session.playerIds, sessionMatches],
  );

  const minMatchCount = useMemo(() => {
    if (activeAttendees.length === 0) return 0;
    return Math.min(...activeAttendees.map((player) => matchCounts.get(player.id) ?? 0));
  }, [activeAttendees, matchCounts]);

  const maxMatchCount = useMemo(() => {
    if (activeAttendees.length === 0) return 0;
    return Math.max(...activeAttendees.map((player) => matchCounts.get(player.id) ?? 0));
  }, [activeAttendees, matchCounts]);

  const hasFairnessGap = maxMatchCount > minMatchCount;

  const teamA = session.draftTeamAPlayerIds;
  const teamB = session.draftTeamBPlayerIds;
  const teamAName = formatPairNames(teamA, playerName);
  const teamBName = formatPairNames(teamB, playerName);

  const currentMatch = sessionMatches.find((match) => match.status === "in_progress") ?? null;
  const previousMatch = [...sessionMatches].reverse().find((match) => match.status !== "in_progress") ?? null;
  const nextMatchNumber = sessionMatches.reduce((max, match) => Math.max(max, match.matchNumber), 0) + 1;
  const currentStepIndex = session.status === "completed"
    ? workflowProgress.length - 1
    : workflowProgress.findIndex((item) => item.step === session.workflowStep);
  const sessionDate = formatSessionDate(session.sessionDate);

  const nextMatchSuggestion = useMemo(
    () => suggestFairTeams(activeAttendees, sessionMatches, { avoidMatchupKey }),
    [activeAttendees, avoidMatchupKey, sessionMatches],
  );

  async function updateSession(patch: Partial<BadmintonSession>) {
    if (!canManage) return false;
    const updated = { ...session, ...patch };
    if (!(await onUpdateSession(updated))) {
      setError("Could not save this session step. Check your connection and try again.");
      return false;
    }
    setError("");
    return true;
  }

  function togglePlayer(playerId: string) {
    if (!canManage || playerId === session.bookedByPlayerId) return;
    const selected = session.playerIds.includes(playerId);
    void updateSession({
      playerIds: selected ? session.playerIds.filter((id) => id !== playerId) : [...session.playerIds, playerId],
      playersConfirmed: false,
      workflowStep: "players",
      draftTeamAPlayerIds: [],
      draftTeamBPlayerIds: [],
      draftBettingPairs: [],
    });
  }

  async function confirmPlayers() {
    if (!canManage) return;
    if (!session.playerIds.includes(session.bookedByPlayerId) || session.playerIds.length === 0) {
      setError("The court booker must be included in the attending players.");
      return;
    }
    const suggestion = suggestFairTeams(activeAttendees, sessionMatches);
    const saved = await updateSession({
      playersConfirmed: true,
      workflowStep: "teams",
      draftTeamAPlayerIds: suggestion ? suggestion.teamA : [],
      draftTeamBPlayerIds: suggestion ? suggestion.teamB : [],
      draftBettingPairs: [],
    });
    if (saved) {
      setAvoidMatchupKey(suggestion ? suggestion.matchupKey : null);
      onNotify(`${session.playerIds.length} attending players confirmed.`);
    }
  }

  function suggestNextTeams() {
    if (!canManage) return;
    if (!session.playersConfirmed) {
      setError("Confirm the attending players before generating teams.");
      return;
    }
    const currentKey = teamA.length === 2 && teamB.length === 2
      ? buildMatchupKey([teamA[0], teamA[1]], [teamB[0], teamB[1]])
      : avoidMatchupKey;
    const suggestion = suggestFairTeams(activeAttendees, sessionMatches, { avoidMatchupKey: currentKey });
    if (!suggestion) {
      setError("Four active confirmed players are needed for doubles.");
      return;
    }
    setAvoidMatchupKey(suggestion.matchupKey);
    void updateSession({
      workflowStep: "teams",
      draftTeamAPlayerIds: suggestion.teamA,
      draftTeamBPlayerIds: suggestion.teamB,
      draftBettingPairs: [],
    });
  }

  function shuffleRandom() {
    if (!canManage) return;
    if (!session.playersConfirmed) {
      setError("Confirm the attending players before generating teams.");
      return;
    }
    const generated = generateRandomTeams(activeAttendees);
    if (!generated) {
      setError("Four active confirmed players are needed for doubles.");
      return;
    }
    setAvoidMatchupKey(buildMatchupKey(generated.teamA, generated.teamB));
    void updateSession({
      workflowStep: "teams",
      draftTeamAPlayerIds: generated.teamA,
      draftTeamBPlayerIds: generated.teamB,
      draftBettingPairs: [],
    });
  }

  function startManualTeams() {
    if (!canManage) return;
    if (activeAttendees.length < 4) {
      setError("Four active confirmed players are needed for doubles.");
      return;
    }
    const sorted = [...activeAttendees].sort(
      (a, b) => (matchCounts.get(a.id) ?? 0) - (matchCounts.get(b.id) ?? 0),
    );
    void updateSession({
      workflowStep: "teams",
      draftTeamAPlayerIds: [sorted[0].id, sorted[1].id],
      draftTeamBPlayerIds: [sorted[2].id, sorted[3].id],
      draftBettingPairs: [],
    });
  }

  function editTeamPlayer(team: "A" | "B", slot: number, playerId: string) {
    if (!canManage) return;
    const target = team === "A" ? [...teamA] : [...teamB];
    const other = team === "A" ? [...teamB] : [...teamA];
    const displaced = target[slot];
    const sameTeamSlot = target.indexOf(playerId);
    const otherSlot = other.indexOf(playerId);
    target[slot] = playerId;
    if (sameTeamSlot >= 0 && sameTeamSlot !== slot) target[sameTeamSlot] = displaced;
    else if (otherSlot >= 0) other[otherSlot] = displaced;
    void updateSession({
      draftTeamAPlayerIds: team === "A" ? target : other,
      draftTeamBPlayerIds: team === "B" ? target : other,
      draftBettingPairs: [],
    });
  }

  function confirmTeams() {
    if (!canManage) return;
    const selected = [...teamA, ...teamB];
    if (teamA.length !== 2 || teamB.length !== 2 || new Set(selected).size !== 4 || selected.some((id) => !session.playerIds.includes(id))) {
      setError("Select four different confirmed session players before continuing.");
      return;
    }
    const defaultAmount = session.defaultBetPaise;
    void updateSession({
      workflowStep: "match_setup",
      draftBettingPairs: [
        { id: crypto.randomUUID(), playerAId: teamA[0], playerBId: teamB[0], amountPaise: defaultAmount },
        { id: crypto.randomUUID(), playerAId: teamA[1], playerBId: teamB[1], amountPaise: defaultAmount },
      ],
    });
    setBetAmount(paiseToRupeeInput(defaultAmount));
  }

  function changePair(index: number, side: "playerAId" | "playerBId", playerId: string) {
    if (!canManage) return;
    const pairs = session.draftBettingPairs.map((pair) => ({ ...pair }));
    const oldPlayerId = pairs[index][side];
    const otherIndex = pairs.findIndex((pair, pairIndex) => pairIndex !== index && pair[side] === playerId);
    pairs[index][side] = playerId;
    if (otherIndex >= 0) pairs[otherIndex][side] = oldPlayerId;
    void updateSession({ draftBettingPairs: pairs });
  }

  function swapPairings() {
    if (!canManage) return;
    const pairs = session.draftBettingPairs;
    if (pairs.length !== 2) return;
    void updateSession({
      draftBettingPairs: [
        { ...pairs[0], playerBId: pairs[1].playerBId },
        { ...pairs[1], playerBId: pairs[0].playerBId },
      ],
    });
  }

  function setBetAmountValue(value: string) {
    setBetAmount(value);
  }

  function commitBetAmountDraft() {
    if (!canManage) return;
    const amountPaise = parseRupeesToPaise(betAmount);
    if (amountPaise === null || session.draftBettingPairs.length === 0) return;
    if (session.draftBettingPairs.every((pair) => pair.amountPaise === amountPaise)) return;
    void updateSession({
      draftBettingPairs: session.draftBettingPairs.map((pair) => ({ ...pair, amountPaise })),
    });
  }

  async function startMatch() {
    if (!canManage) return;
    const amountPaise = parseRupeesToPaise(betAmount);
    if (amountPaise === null || amountPaise < 0) {
      setError("Enter a valid match amount with up to two decimal places.");
      return;
    }
    if (session.draftBettingPairs.length !== 2) {
      setError("Confirm both player pairings before starting the match.");
      return;
    }
    const now = new Date().toISOString();
    const match: MatchRecord = {
      id: crypto.randomUUID(),
      sessionId: session.id,
      matchNumber: nextMatchNumber,
      teamAPlayerIds: [teamA[0], teamA[1]],
      teamBPlayerIds: [teamB[0], teamB[1]],
      bettingPairs: session.draftBettingPairs.map((pair) => ({ ...pair, amountPaise })) as MatchRecord["bettingPairs"],
      winningTeam: null,
      status: "in_progress",
      createdAt: now,
      updatedAt: now,
    };
    if (!(await onStartMatch(session.id, match))) {
      setError("Could not start this match. Check the saved teams and try again.");
    } else {
      setError("");
      onNotify(`Match #${nextMatchNumber} started: ${teamAName} vs ${teamBName}.`);
    }
  }

  async function resolveMatch(winningTeam: "A" | "B" | null) {
    if (!canManage || !currentMatch) return;
    const result: MatchRecord = {
      ...currentMatch,
      winningTeam,
      status: winningTeam ? "completed" : "abandoned",
      updatedAt: new Date().toISOString(),
    };
    if (!(await onResolveMatch(session.id, result))) {
      setError("Could not save this match result. Try again.");
    } else {
      setError("");
      setAvoidMatchupKey(null);
      const winningIds = winningTeam === "A" ? currentMatch.teamAPlayerIds : currentMatch.teamBPlayerIds;
      onNotify(
        winningTeam
          ? `Match #${currentMatch.matchNumber}: ${formatPairNames(winningIds, playerName)} won.`
          : `Match #${currentMatch.matchNumber} cancelled.`,
        winningTeam ? "success" : "info",
      );
    }
  }

  function applySuggestedNextMatch() {
    if (!canManage) return;
    const suggestion = nextMatchSuggestion ?? suggestFairTeams(activeAttendees, sessionMatches);
    setAvoidMatchupKey(suggestion ? suggestion.matchupKey : null);
    void updateSession({
      workflowStep: "teams",
      draftTeamAPlayerIds: suggestion ? suggestion.teamA : [],
      draftTeamBPlayerIds: suggestion ? suggestion.teamB : [],
      draftBettingPairs: [],
    });
  }

  function pickNextMatchManually() {
    if (!canManage) return;
    const sorted = [...activeAttendees].sort(
      (a, b) => (matchCounts.get(a.id) ?? 0) - (matchCounts.get(b.id) ?? 0),
    );
    void updateSession({
      workflowStep: "teams",
      draftTeamAPlayerIds: sorted.length >= 4 ? [sorted[0].id, sorted[1].id] : [],
      draftTeamBPlayerIds: sorted.length >= 4 ? [sorted[2].id, sorted[3].id] : [],
      draftBettingPairs: [],
    });
  }

  function finishSession() {
    if (!canManage) return;
    setError("");
    setEndConfirmationOpen(true);
  }

  async function confirmEndSession() {
    if (!canManage) return;
    if (!(await onEndSession(session.id))) {
      setError("Could not end the session. Try again.");
      return;
    }
    setError("");
    setEndConfirmationOpen(false);
    onNotify(`Ended “${session.name}”.`);
  }

  async function confirmDeleteSummary() {
    if (!canManage) return;
    setDeleteSummaryOpen(false);
    if (!(await onDeleteSummary(session.id))) {
      setError("Could not delete this session summary. Try again.");
      return;
    }
    onNotify(`Deleted “${session.name}” summary and involved settlements.`, "info");
  }

  const participationList = useMemo(
    () => [...attendingPlayers].sort((a, b) =>
      (matchCounts.get(a.id) ?? 0) - (matchCounts.get(b.id) ?? 0) || a.name.localeCompare(b.name)),
    [attendingPlayers, matchCounts],
  );

  const showParticipationOverview = session.playersConfirmed
    && session.status !== "completed"
    && (session.workflowStep === "teams"
      || session.workflowStep === "match_setup"
      || session.workflowStep === "result"
      || session.workflowStep === "next_match");

  return (
    <div className="session-workflow">
      <header className="session-workflow-header">
        <button className="button button-quiet workflow-back" onClick={onBack} type="button"><ArrowLeft size={15} />All sessions</button>
        <div className="workflow-title-row">
          <div>
            <p className="eyebrow">SESSION SCOREBOOK</p>
            <h1>{session.name}</h1>
            <p><CalendarDays size={14} />{sessionDate} · {session.startTime}–{session.endTime}</p>
          </div>
          <span className={`session-status status-${session.status}`}>{session.status === "active" ? "Live" : session.status}</span>
        </div>
        <ol className="workflow-progress" aria-label="Session progress">
          <li className="workflow-session-step done"><span>1</span><strong>Session</strong></li>
          {workflowProgress.map((item, index) => (
            <li className={index < currentStepIndex ? "done" : index === currentStepIndex ? "current" : ""} key={item.step}>
              <span>{index + 2}</span>
              <strong>{item.label}</strong>
            </li>
          ))}
        </ol>
      </header>

      {!canManage && session.status !== "completed" && (
        <div className="local-notice viewer-notice" role="status">
          <Eye size={16} />
          <span><strong>Viewer mode.</strong> You have read-only access to this session. Organizers manage teams and scores.</span>
        </div>
      )}

      {showParticipationOverview && (
        <section className="participation-strip" aria-label="Player match participation">
          <div className="participation-strip-head">
            <div>
              <strong>Match participation</strong>
              <span>{hasFairnessGap ? "Players with fewer matches are highlighted for the next game." : "Everyone has equal court time so far."}</span>
            </div>
            <span className="participation-total">{completedCount} completed</span>
          </div>
          <div className="participation-grid">
            {participationList.map((player) => {
              const count = matchCounts.get(player.id) ?? 0;
              const isPriority = player.isActive && hasFairnessGap && count === minMatchCount;
              return (
                <div className={`participation-chip${isPriority ? " is-priority" : ""}`} key={player.id}>
                  <span className="participation-chip-name">{player.name}</span>
                  <strong className="participation-chip-count">{count} played</strong>
                  {isPriority && <span className="participation-priority-tag">Fewest</span>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {session.workflowStep === "players" && session.status !== "completed" && (
        <section className="workflow-panel">
          <div className="workflow-panel-heading">
            <div>
              <p className="eyebrow">STEP 2 · ATTENDANCE</p>
              <h2>SELECT ATTENDING PLAYERS</h2>
              <p>The court booker is included. Confirm attendance before building teams.</p>
            </div>
            <span className="selection-count">{session.playerIds.length} selected</span>
          </div>
          <div className="workflow-player-list">
            {players.map((player) => {
              const isSelected = session.playerIds.includes(player.id);
              const isBooker = player.id === session.bookedByPlayerId;
              const played = matchCounts.get(player.id) ?? 0;
              return (
                <div className={`workflow-player${isSelected ? " is-selected" : ""}${player.isActive ? "" : " is-inactive"}`} key={player.id}>
                  <label className="workflow-player-select">
                    <input
                      checked={isSelected}
                      disabled={!canManage || !player.isActive || isBooker}
                      onChange={() => togglePlayer(player.id)}
                      type="checkbox"
                    />
                    <span className="player-avatar">{getPlayerInitials(player.name)}</span>
                    <span className="workflow-player-copy">
                      <strong>{player.name}{isBooker ? " · Court booker" : ""}</strong>
                      <small>{played} match{played === 1 ? "" : "es"} played{player.isActive ? "" : " · Inactive"}</small>
                    </span>
                  </label>
                  {canManage && (
                    <div className="workflow-player-actions">
                      <button aria-label={`Edit ${player.name}`} className="icon-button" onClick={() => onEditPlayer(player)} title="Edit player" type="button"><Pencil size={14} /></button>
                      <button aria-label={`Delete ${player.name}`} className="icon-button delete-player-button" onClick={() => onRequestDeletePlayer(player)} title="Delete player" type="button"><Trash2 size={14} /></button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {canManage && (
            <div className="workflow-actions split-actions">
              <button className="button button-secondary" onClick={onAddPlayer} type="button"><UsersRound size={15} />Add player</button>
              <button className="button button-primary" onClick={confirmPlayers} type="button"><Check size={15} />Confirm players</button>
            </div>
          )}
        </section>
      )}

      {session.workflowStep === "teams" && session.status !== "completed" && (
        <section className="workflow-panel">
          <div className="workflow-panel-heading">
            <div>
              <p className="eyebrow">STEP 3 · DOUBLES TEAMS</p>
              <h2>MATCH #{nextMatchNumber} TEAMS</h2>
              <p>{attendingPlayers.length} confirmed players · 4 players per match.</p>
            </div>
            {canManage && sessionMatches.length === 0 && (
              <button className="button button-secondary" onClick={() => void updateSession({ playersConfirmed: false, workflowStep: "players" })} type="button"><Pencil size={14} />Edit players</button>
            )}
          </div>
          {activeAttendees.length < 4 ? (
            <div className="empty-state workflow-empty">
              <UsersRound size={18} />
              <strong>Four active confirmed players are needed</strong>
              <p>Add or select more players for this session before building teams.</p>
              {canManage && <button className="button button-secondary" onClick={() => void updateSession({ workflowStep: "players" })} type="button">Select players</button>}
            </div>
          ) : (
            <>
              {canManage && (
                <div className="workflow-team-actions">
                  <button className="button button-secondary" onClick={suggestNextTeams} type="button"><Sparkles size={15} />Suggest fair teams</button>
                  <button className="button button-secondary" onClick={shuffleRandom} type="button"><Dices size={15} />Shuffle random</button>
                  <button className="button button-secondary" onClick={startManualTeams} type="button"><UsersRound size={15} />Manual pick</button>
                </div>
              )}
              {teamA.length === 2 && teamB.length === 2 && (
                <div className="workflow-teams-board">
                  {[
                    { side: "A" as const, ids: teamA, title: teamAName },
                    { side: "B" as const, ids: teamB, title: teamBName },
                  ].map(({ side, ids, title }) => (
                    <div className={`team-column team-${side.toLowerCase()}`} key={side}>
                      <div className="team-label">
                        <span>{title}</span>
                      </div>
                      {ids.map((playerId, index) => (
                        <div className="team-player-select" key={`${side}-${index}`}>
                          <span className="player-avatar">{getPlayerInitials(playerName(playerId))}</span>
                          {canManage ? (
                            <PlayerSelect
                              ariaLabel={`${title} player ${index + 1}`}
                              className="team-player-picker"
                              onChange={(nextPlayerId) => editTeamPlayer(side, index, nextPlayerId)}
                              options={activeAttendees.map((player) => {
                                const played = matchCounts.get(player.id) ?? 0;
                                return { value: player.id, label: `${player.name} (${played} played)` };
                              })}
                              value={playerId}
                            />
                          ) : (
                            <strong className="team-readonly-name">
                              {playerName(playerId)} ({matchCounts.get(playerId) ?? 0} played)
                            </strong>
                          )}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
              {canManage && (
                <div className="workflow-actions">
                  <span>Swap any player above, or confirm these teams to set betting amounts.</span>
                  <button className="button button-primary" disabled={teamA.length !== 2 || teamB.length !== 2} onClick={confirmTeams} type="button"><Check size={15} />Confirm teams</button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {session.workflowStep === "match_setup" && session.status !== "completed" && (
        <section className="workflow-panel">
          <div className="workflow-panel-heading">
            <div>
              <p className="eyebrow">STEP 4 · MATCH {nextMatchNumber}</p>
              <h2>CONFIRM INDIVIDUAL BET PAIRS</h2>
              <p>Each player faces one opponent directly (no pooled team bets).</p>
            </div>
            {canManage && <button className="button button-secondary" onClick={() => void updateSession({ workflowStep: "teams", draftBettingPairs: [] })} type="button"><Pencil size={14} />Change teams</button>}
          </div>
          <div className="workflow-match-teams">
            <div className="workflow-team-summary team-a">
              <span>{teamAName.toUpperCase()}</span>
              {teamA.map((id) => (
                <strong key={id}>{playerName(id)} <small>({matchCounts.get(id) ?? 0} played)</small></strong>
              ))}
            </div>
            <span className="workflow-versus">VS</span>
            <div className="workflow-team-summary team-b">
              <span>{teamBName.toUpperCase()}</span>
              {teamB.map((id) => (
                <strong key={id}>{playerName(id)} <small>({matchCounts.get(id) ?? 0} played)</small></strong>
              ))}
            </div>
          </div>
          <div className="field workflow-bet-field">
            <label htmlFor="workflow-bet-amount">Amount per pairing (₹)</label>
            <input
              disabled={!canManage}
              id="workflow-bet-amount"
              inputMode="decimal"
              onBlur={commitBetAmountDraft}
              onChange={(event) => setBetAmountValue(event.target.value)}
              value={betAmount}
            />
            <span className="field-hint">Starts from session default ({formatPaise(session.defaultBetPaise)}).</span>
          </div>
          <div className="workflow-pairings-heading">
            <div><h3>Player pairings</h3><span>Exact head-to-head payout pairs.</span></div>
            {canManage && <button className="text-action" onClick={swapPairings} type="button"><RotateCcw size={13} />Swap opponents</button>}
          </div>
          <div className="workflow-pairing-list">
            {session.draftBettingPairs.map((pair, index) => (
              <div className="workflow-pairing-row" key={pair.id}>
                <span className="pair-number">{index + 1}</span>
                {canManage ? (
                  <PlayerSelect
                    ariaLabel={`Pair ${index + 1} player from ${teamAName}`}
                    className="workflow-pairing-picker"
                    onChange={(playerId) => changePair(index, "playerAId", playerId)}
                    options={teamA.map((id) => ({ value: id, label: playerName(id) }))}
                    value={pair.playerAId}
                  />
                ) : (
                  <strong className="pairing-readonly-name">{playerName(pair.playerAId)}</strong>
                )}
                <span className="pair-vs">vs</span>
                {canManage ? (
                  <PlayerSelect
                    ariaLabel={`Pair ${index + 1} player from ${teamBName}`}
                    className="workflow-pairing-picker"
                    onChange={(playerId) => changePair(index, "playerBId", playerId)}
                    options={teamB.map((id) => ({ value: id, label: playerName(id) }))}
                    value={pair.playerBId}
                  />
                ) : (
                  <strong className="pairing-readonly-name">{playerName(pair.playerBId)}</strong>
                )}
                <strong>{formatPaise(parseRupeesToPaise(betAmount) ?? pair.amountPaise)}</strong>
              </div>
            ))}
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          {canManage && (
            <div className="workflow-actions">
              <button className="button button-secondary" onClick={() => void updateSession({ workflowStep: "teams" })} type="button"><ArrowLeft size={14} />Back</button>
              <button className="button button-primary" onClick={startMatch} type="button"><Trophy size={15} />Start match #{nextMatchNumber}</button>
            </div>
          )}
        </section>
      )}

      {session.workflowStep === "result" && session.status !== "completed" && (
        currentMatch ? (
          (() => {
            const livePairA = formatPairNames(currentMatch.teamAPlayerIds, playerName);
            const livePairB = formatPairNames(currentMatch.teamBPlayerIds, playerName);
            return (
              <section className="workflow-panel result-panel">
                <div className="workflow-panel-heading">
                  <div>
                    <p className="eyebrow">STEP 5 · MATCH {currentMatch.matchNumber} IN PROGRESS</p>
                    <h2>WHO WON?</h2>
                    <p>Tap the winning pair. Cancelled matches create zero payouts.</p>
                  </div>
                  <span className="session-status status-active">Match live</span>
                </div>
                <div className="workflow-match-teams">
                  <div className="workflow-team-summary team-a">
                    <span>{livePairA}</span>
                    {currentMatch.teamAPlayerIds.map((id) => <strong key={id}>{playerName(id)}</strong>)}
                  </div>
                  <span className="workflow-versus">VS</span>
                  <div className="workflow-team-summary team-b">
                    <span>{livePairB}</span>
                    {currentMatch.teamBPlayerIds.map((id) => <strong key={id}>{playerName(id)}</strong>)}
                  </div>
                </div>
                <div className="workflow-pairing-list result-pairings">
                  {currentMatch.bettingPairs.map((pair, index) => (
                    <div className="workflow-pairing-row" key={pair.id}>
                      <span className="pair-number">{index + 1}</span>
                      <strong>{playerName(pair.playerAId)}</strong>
                      <span className="pair-vs">vs</span>
                      <strong>{playerName(pair.playerBId)}</strong>
                      <strong>{formatPaise(pair.amountPaise)}</strong>
                    </div>
                  ))}
                </div>
                {canManage && (
                  <>
                    <div className="workflow-winner-actions">
                      <button className="winner-button winner-a" onClick={() => resolveMatch("A")} type="button">
                        <Trophy size={18} />
                        <span>{livePairA}</span>
                        <span className="winner-members">Mark as winners</span>
                      </button>
                      <button className="winner-button winner-b" onClick={() => resolveMatch("B")} type="button">
                        <Trophy size={18} />
                        <span>{livePairB}</span>
                        <span className="winner-members">Mark as winners</span>
                      </button>
                    </div>
                    <button className="abandoned-button" onClick={() => resolveMatch(null)} type="button">Abandoned / Cancelled</button>
                  </>
                )}
                <SessionLiveOverview matchCounts={matchCounts} matches={sessionMatches} playerName={playerName} session={session} />
              </section>
            );
          })()
        ) : (
          <section className="workflow-panel">
            <div className="empty-state workflow-empty">
              <Trophy size={18} />
              <strong>No live match in progress</strong>
              <p>Review suggested teams to start the next match or open the session summary.</p>
              {canManage && <button className="button button-primary" onClick={applySuggestedNextMatch} type="button">Build next teams</button>}
            </div>
          </section>
        )
      )}

      {session.workflowStep === "next_match" && session.status !== "completed" && (
        previousMatch ? (
          (() => {
            const winningIds = previousMatch.winningTeam === "A" ? previousMatch.teamAPlayerIds : previousMatch.teamBPlayerIds;
            const losingIds = previousMatch.winningTeam === "A" ? previousMatch.teamBPlayerIds : previousMatch.teamAPlayerIds;
            const winningPair = formatPairNames(winningIds, playerName);
            const losingPair = formatPairNames(losingIds, playerName);
            const suggestedPairA = nextMatchSuggestion ? formatPairNames(nextMatchSuggestion.teamA, playerName) : "";
            const suggestedPairB = nextMatchSuggestion ? formatPairNames(nextMatchSuggestion.teamB, playerName) : "";
            return (
              <section className="workflow-panel next-match-panel">
                <div className="workflow-panel-heading">
                  <div>
                    <p className="eyebrow">MATCH {previousMatch.matchNumber} RESULT</p>
                    <h2>{previousMatch.status === "abandoned" ? "Match cancelled" : `${winningPair} won`}</h2>
                    <p>
                      {previousMatch.status === "abandoned"
                        ? "No match payments or match counts were added."
                        : `Beat ${losingPair}`}
                    </p>
                  </div>
                  <span className={`session-status${previousMatch.status === "completed" ? " status-active" : ""}`}>
                    {previousMatch.status === "completed" ? "Saved" : "Cancelled"}
                  </span>
                </div>
                {previousMatch.status === "completed" && (
                  <div className="result-transaction-list">
                    {calculateBettingTransactions(previousMatch).map((transaction) => (
                      <div className="result-transaction-row" key={`${transaction.matchId}-${transaction.fromPlayerId}-${transaction.toPlayerId}`}>
                        <span aria-label={`${playerName(transaction.fromPlayerId)} pays ${playerName(transaction.toPlayerId)}`} role="img">
                          <strong>{playerName(transaction.fromPlayerId)}</strong>
                          <ArrowRight aria-hidden="true" className="transfer-arrow" size={14} />
                          <strong>{playerName(transaction.toPlayerId)}</strong>
                        </span>
                        <b>{formatPaise(transaction.amountPaise)}</b>
                      </div>
                    ))}
                  </div>
                )}

                {canManage && nextMatchSuggestion && (
                  <div className="next-suggestion-card">
                    <div className="next-suggestion-head">
                      <div>
                        <p className="eyebrow">NEXT MATCH · #{nextMatchNumber}</p>
                        <h3>{suggestedPairA} vs {suggestedPairB}</h3>
                      </div>
                      <button
                        className="button button-quiet"
                        onClick={() => setAvoidMatchupKey(nextMatchSuggestion.matchupKey)}
                        type="button"
                      >
                        <RotateCcw size={13} />Swap mix
                      </button>
                    </div>
                    <div className="next-suggestion-teams">
                      <div className="next-suggestion-team team-a">
                        <strong>{suggestedPairA}</strong>
                        <div className="next-suggestion-players">
                          {nextMatchSuggestion.teamA.map((id) => (
                            <span key={id}>{playerName(id)} · {matchCounts.get(id) ?? 0} played</span>
                          ))}
                        </div>
                      </div>
                      <div className="next-suggestion-team team-b">
                        <strong>{suggestedPairB}</strong>
                        <div className="next-suggestion-players">
                          {nextMatchSuggestion.teamB.map((id) => (
                            <span key={id}>{playerName(id)} · {matchCounts.get(id) ?? 0} played</span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <SessionLiveOverview matchCounts={matchCounts} matches={sessionMatches} playerName={playerName} session={session} />
                {error && <p className="form-error" role="alert">{error}</p>}
                {canManage && (
                  <div className="workflow-actions next-match-actions">
                    <button className="button button-secondary" onClick={finishSession} type="button">End session</button>
                    <div className="next-match-cta-group">
                      <button className="button button-secondary" onClick={pickNextMatchManually} type="button">Pick manually</button>
                      <button className="button button-primary" onClick={applySuggestedNextMatch} type="button">
                        <Sparkles size={15} />{nextMatchSuggestion ? `Accept suggested · #${nextMatchNumber}` : `Next match · #${nextMatchNumber}`}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            );
          })()
        ) : (
          <section className="workflow-panel">
            <div className="empty-state workflow-empty">
              <Dices size={18} />
              <strong>Ready for the next match</strong>
              <p>Use smart fair team suggestions or pick teams manually.</p>
              {canManage && (
                <div className="workflow-actions next-match-actions">
                  <button className="button button-secondary" onClick={finishSession} type="button">End session</button>
                  <button className="button button-primary" onClick={applySuggestedNextMatch} type="button">Next match</button>
                </div>
              )}
            </div>
          </section>
        )
      )}

      {session.status === "completed" || session.workflowStep === "summary" ? (
        <SessionSummaryView
          canDeleteSummary={canManage}
          footer={<button className="button button-secondary" onClick={onBack} type="button"><ArrowLeft size={14} />All sessions</button>}
          matches={sessionMatches}
          onCopyCode={(code) => onNotify(`Summary code ${code} copied.`)}
          onDeleteSummary={() => setDeleteSummaryOpen(true)}
          players={players}
          session={session}
        />
      ) : null}

      <ConfirmDialog
        confirmLabel="Delete summary"
        description={`Delete “${session.name}” along with its matches, court reimbursements, and all betting settlements it was involved in? This cannot be undone.`}
        onCancel={() => setDeleteSummaryOpen(false)}
        onConfirm={() => void confirmDeleteSummary()}
        open={deleteSummaryOpen}
        title="Delete session summary?"
        tone="danger"
      />

      <ConfirmDialog
        cancelLabel="Keep session open"
        confirmLabel="End session"
        description="The session summary and MVP results will open. Match history remains available."
        onCancel={() => setEndConfirmationOpen(false)}
        onConfirm={() => void confirmEndSession()}
        open={endConfirmationOpen}
        title="End this session?"
      />

      {error && session.workflowStep !== "match_setup" && session.workflowStep !== "result" && session.workflowStep !== "next_match" && <p className="form-error workflow-error" role="alert">{error}</p>}
    </div>
  );
}

function SessionLiveOverview({
  session,
  matches,
  matchCounts,
  playerName,
}: {
  session: BadmintonSession;
  matches: MatchRecord[];
  matchCounts: Map<string, number>;
  playerName: (id: string) => string;
}) {
  const transactions = matches.flatMap((match) => calculateBettingTransactions(match));
  const balances = getBalances(transactions);
  return (
    <section className="session-live-overview">
      <div className="live-overview-heading">
        <div>
          <h3>Session at a glance</h3>
          <span>{session.startTime}–{session.endTime} · {session.playerIds.length} confirmed players · {matches.filter((match) => match.status === "completed").length} matches played</span>
        </div>
        {matches.some((match) => match.status === "in_progress") && <strong>Match {matches.find((match) => match.status === "in_progress")?.matchNumber} live</strong>}
      </div>
      <div className="live-overview-columns">
        <div>
          <h4>Confirmed players · played & match balance</h4>
          {session.playerIds.map((id) => {
            const count = matchCounts.get(id) ?? 0;
            const balance = balances.get(id) ?? 0;
            return (
              <div className="live-balance-row" key={id}>
                <span>{playerName(id)} <small className="live-played-pill">({count} played)</small></span>
                <strong className={balance > 0 ? "receivable" : balance < 0 ? "payable" : ""}>
                  {balance > 0 ? "+" : ""}{formatPaise(balance)}
                </strong>
              </div>
            );
          })}
        </div>
        <div>
          <h4>Recent matches</h4>
          {matches.slice(-3).reverse().map((match) => <SummaryMatchCard key={match.id} match={match} playerName={playerName} />)}
        </div>
      </div>
      <div className="live-betting-ledger">
        <h4>Match payments</h4>
        {transactions.length === 0 ? <p>No payments are recorded until a match has a winner.</p> : transactions.map((transaction) => (
          <div className="live-balance-row" key={`${transaction.matchId}-${transaction.fromPlayerId}-${transaction.toPlayerId}`}>
            <span>Match {matches.find((match) => match.id === transaction.matchId)?.matchNumber} · <span className="transfer-copy">{playerName(transaction.fromPlayerId)} → {playerName(transaction.toPlayerId)}</span></span>
            <strong>{formatPaise(transaction.amountPaise)}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
