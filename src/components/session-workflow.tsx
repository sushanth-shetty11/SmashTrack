"use client";

import {
  ArrowRight,
  ArrowLeft,
  CalendarDays,
  Check,
  Dices,
  Pencil,
  RotateCcw,
  Shuffle,
  Trash2,
  Trophy,
  UsersRound,
} from "lucide-react";
import { useState } from "react";
import { formatPaise, parseRupeesToPaise, splitCourtCost, type BadmintonSession, type SessionWorkflowStep } from "@/lib/finance";
import { calculateBettingTransactions, generateTeams, type MatchRecord, type TeamMode } from "@/lib/matches";
import { getBalances, getCourtSuggestions, getNetBettingSuggestions } from "@/lib/settlement";
import { calculatePlayerStatistics } from "@/lib/statistics";
import { skillNames } from "@/lib/player-skills";
import PlayerSelect from "@/components/player-select";

type Player = { id: string; name: string; skillRating: number; isActive: boolean; createdAt: string };

const workflowProgress: { step: SessionWorkflowStep; label: string }[] = [
  { step: "players", label: "Players" },
  { step: "teams", label: "Teams" },
  { step: "match_setup", label: "Match" },
  { step: "result", label: "Result" },
  { step: "next_match", label: "Next / End" },
  { step: "summary", label: "Summary" },
];

function amountToInput(amountPaise: number) {
  return `${Math.floor(amountPaise / 100)}.${String(amountPaise % 100).padStart(2, "0")}`;
}

function playerInitials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

export default function SessionWorkflow({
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
}: {
  session: BadmintonSession;
  players: Player[];
  matches: MatchRecord[];
  onBack: () => void;
  onAddPlayer: () => void;
  onEditPlayer: (player: Player) => void;
  onRequestDeletePlayer: (player: Player) => void;
  onUpdateSession: (session: BadmintonSession) => boolean;
  onStartMatch: (sessionId: string, match: MatchRecord) => boolean;
  onResolveMatch: (sessionId: string, match: MatchRecord) => boolean;
  onEndSession: (sessionId: string) => boolean;
}) {
  const [betAmount, setBetAmount] = useState(() => amountToInput(session.draftBettingPairs[0]?.amountPaise ?? session.defaultBetPaise));
  const [error, setError] = useState("");
  const [endConfirmationOpen, setEndConfirmationOpen] = useState(false);

  const sessionMatches = matches.filter((match) => match.sessionId === session.id).sort((a, b) => a.matchNumber - b.matchNumber);
  const attendingPlayers = session.playerIds
    .map((id) => players.find((player) => player.id === id))
    .filter((player): player is Player => Boolean(player));
  const activeAttendees = attendingPlayers.filter((player) => player.isActive);
  const teamA = session.draftTeamAPlayerIds;
  const teamB = session.draftTeamBPlayerIds;
  const currentMatch = sessionMatches.find((match) => match.status === "in_progress") ?? null;
  const previousMatch = [...sessionMatches].reverse().find((match) => match.status !== "in_progress") ?? null;
  const nextMatchNumber = sessionMatches.reduce((max, match) => Math.max(max, match.matchNumber), 0) + 1;
  const currentStepIndex = session.status === "completed"
    ? workflowProgress.length - 1
    : workflowProgress.findIndex((item) => item.step === session.workflowStep);
  const sessionDate = new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", year: "numeric" })
    .format(new Date(`${session.sessionDate}T00:00:00`));

  function playerName(id: string) {
    return players.find((player) => player.id === id)?.name ?? "Removed player";
  }

  function updateSession(patch: Partial<BadmintonSession>) {
    const updated = { ...session, ...patch };
    if (!onUpdateSession(updated)) setError("Could not save this session step. Check browser storage and try again.");
    else setError("");
  }

  function togglePlayer(playerId: string) {
    if (playerId === session.bookedByPlayerId) return;
    const selected = session.playerIds.includes(playerId);
    updateSession({
      playerIds: selected ? session.playerIds.filter((id) => id !== playerId) : [...session.playerIds, playerId],
      playersConfirmed: false,
      workflowStep: "players",
      draftTeamAPlayerIds: [],
      draftTeamBPlayerIds: [],
      draftBettingPairs: [],
    });
  }

  function confirmPlayers() {
    if (!session.playerIds.includes(session.bookedByPlayerId) || session.playerIds.length === 0) {
      setError("The court booker must be included in the attending players.");
      return;
    }
    updateSession({
      playersConfirmed: true,
      workflowStep: "teams",
      draftTeamAPlayerIds: [],
      draftTeamBPlayerIds: [],
      draftBettingPairs: [],
    });
  }

  function generate(mode: TeamMode) {
    if (!session.playersConfirmed) {
      setError("Confirm the attending players before generating teams.");
      return;
    }
    const priorPartnerships = sessionMatches.flatMap((match) => [match.teamAPlayerIds, match.teamBPlayerIds]);
    const generated = generateTeams(activeAttendees, mode, Math.random, priorPartnerships);
    if (!generated) {
      setError("Four active confirmed players are needed for doubles.");
      return;
    }
    updateSession({
      workflowStep: "teams",
      draftTeamAPlayerIds: generated.teamA,
      draftTeamBPlayerIds: generated.teamB,
      draftBettingPairs: [],
    });
  }

  function startManualTeams() {
    if (activeAttendees.length < 4) {
      setError("Four active confirmed players are needed for doubles.");
      return;
    }
    updateSession({
      workflowStep: "teams",
      draftTeamAPlayerIds: [activeAttendees[0].id, activeAttendees[1].id],
      draftTeamBPlayerIds: [activeAttendees[2].id, activeAttendees[3].id],
      draftBettingPairs: [],
    });
  }

  function editTeamPlayer(team: "A" | "B", slot: number, playerId: string) {
    const target = team === "A" ? [...teamA] : [...teamB];
    const other = team === "A" ? [...teamB] : [...teamA];
    const displaced = target[slot];
    const sameTeamSlot = target.indexOf(playerId);
    const otherSlot = other.indexOf(playerId);
    target[slot] = playerId;
    if (sameTeamSlot >= 0 && sameTeamSlot !== slot) target[sameTeamSlot] = displaced;
    else if (otherSlot >= 0) other[otherSlot] = displaced;
    updateSession({
      draftTeamAPlayerIds: team === "A" ? target : other,
      draftTeamBPlayerIds: team === "B" ? target : other,
      draftBettingPairs: [],
    });
  }

  function confirmTeams() {
    const selected = [...teamA, ...teamB];
    if (teamA.length !== 2 || teamB.length !== 2 || new Set(selected).size !== 4 || selected.some((id) => !session.playerIds.includes(id))) {
      setError("Select four different confirmed session players before continuing.");
      return;
    }
    const defaultAmount = session.defaultBetPaise;
    updateSession({
      workflowStep: "match_setup",
      draftBettingPairs: [
        { id: crypto.randomUUID(), playerAId: teamA[0], playerBId: teamB[0], amountPaise: defaultAmount },
        { id: crypto.randomUUID(), playerAId: teamA[1], playerBId: teamB[1], amountPaise: defaultAmount },
      ],
    });
    setBetAmount(amountToInput(defaultAmount));
  }

  function changePair(index: number, side: "playerAId" | "playerBId", playerId: string) {
    const pairs = session.draftBettingPairs.map((pair) => ({ ...pair }));
    const oldPlayerId = pairs[index][side];
    const otherIndex = pairs.findIndex((pair, pairIndex) => pairIndex !== index && pair[side] === playerId);
    pairs[index][side] = playerId;
    if (otherIndex >= 0) pairs[otherIndex][side] = oldPlayerId;
    updateSession({ draftBettingPairs: pairs });
  }

  function swapPairings() {
    const pairs = session.draftBettingPairs;
    if (pairs.length !== 2) return;
    updateSession({ draftBettingPairs: [
      { ...pairs[0], playerBId: pairs[1].playerBId },
      { ...pairs[1], playerBId: pairs[0].playerBId },
    ] });
  }

  function setBetAmountValue(value: string) {
    setBetAmount(value);
    const amountPaise = parseRupeesToPaise(value);
    if (amountPaise === null) return;
    updateSession({ draftBettingPairs: session.draftBettingPairs.map((pair) => ({ ...pair, amountPaise })) });
  }

  function startMatch() {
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
    if (!onStartMatch(session.id, match)) setError("Could not start this match. Check the saved teams and try again.");
  }

  function resolveMatch(winningTeam: "A" | "B" | null) {
    if (!currentMatch) return;
    const result: MatchRecord = {
      ...currentMatch,
      winningTeam,
      status: winningTeam ? "completed" : "abandoned",
      updatedAt: new Date().toISOString(),
    };
    if (!onResolveMatch(session.id, result)) setError("Could not save this match result. Try again.");
  }

  function startNextMatch() {
    updateSession({
      workflowStep: "teams",
      draftTeamAPlayerIds: [],
      draftTeamBPlayerIds: [],
      draftBettingPairs: [],
    });
  }

  function finishSession() {
    setError("");
    setEndConfirmationOpen(true);
  }

  function confirmEndSession() {
    if (!onEndSession(session.id)) {
      setError("Could not end the session. Try again.");
      return;
    }
    setError("");
    setEndConfirmationOpen(false);
  }

  const transactions = sessionMatches.flatMap((match) => calculateBettingTransactions(match));
  const bettingBalances = getBalances(transactions);
  const courtShares = splitCourtCost(session.courtCostPaise, session.playerIds);
  const courtReceivedByPlayer = new Map<string, number>();
  for (const payment of session.courtPayments) {
    courtReceivedByPlayer.set(payment.fromPlayerId, (courtReceivedByPlayer.get(payment.fromPlayerId) ?? 0) + payment.amountPaise);
  }
  const courtSuggestions = getCourtSuggestions([session]);
  const bettingSuggestions = getNetBettingSuggestions(sessionMatches);
  return (
    <div className="session-workflow">
      <header className="session-workflow-header">
        <button className="button button-quiet workflow-back" onClick={onBack} type="button"><ArrowLeft size={15} />All sessions</button>
        <div className="workflow-title-row">
          <div><p className="eyebrow">SESSION WORKFLOW</p><h1>{session.name}</h1><p><CalendarDays size={13} />{sessionDate} · {session.startTime}–{session.endTime}</p></div>
          <span className={`session-status status-${session.status}`}>{session.status === "active" ? "In progress" : session.status}</span>
        </div>
        <ol className="workflow-progress" aria-label="Session progress">
          <li className="workflow-session-step done"><span>1</span><strong>Session</strong></li>
          {workflowProgress.map((item, index) => <li className={index < currentStepIndex ? "done" : index === currentStepIndex ? "current" : ""} key={item.step}><span>{index + 2}</span><strong>{item.label}</strong></li>)}
        </ol>
      </header>

      {session.workflowStep === "players" && session.status !== "completed" && (
        <section className="workflow-panel">
          <div className="workflow-panel-heading"><div><p className="eyebrow">STEP 2 · ATTENDANCE</p><h2>Select players for this session</h2><p>The court booker is included. Only confirmed players can be picked for teams.</p></div><span className="selection-count">{session.playerIds.length} selected</span></div>
          <div className="workflow-player-list">
            {players.map((player) => (
              <div className={`workflow-player${player.isActive ? "" : " is-inactive"}`} key={player.id}>
                <label className="workflow-player-select"><input checked={session.playerIds.includes(player.id)} disabled={!player.isActive || player.id === session.bookedByPlayerId} onChange={() => togglePlayer(player.id)} type="checkbox" /><span className="player-avatar">{playerInitials(player.name)}</span><span className="workflow-player-copy"><strong>{player.name}{player.id === session.bookedByPlayerId ? " · Court booker" : ""}</strong><small>{skillNames[player.skillRating]} · {player.skillRating}/5{player.isActive ? "" : " · Inactive"}</small></span></label>
                <div className="workflow-player-actions">
                  <button aria-label={`Edit ${player.name} rating`} className="icon-button" onClick={() => onEditPlayer(player)} title="Edit player rating" type="button"><Pencil size={14} /></button>
                  <button aria-label={`Delete ${player.name}`} className="icon-button delete-player-button" onClick={() => onRequestDeletePlayer(player)} title="Delete player" type="button"><Trash2 size={14} /></button>
                </div>
              </div>
            ))}
          </div>
          <div className="workflow-actions split-actions"><button className="button button-secondary" onClick={onAddPlayer} type="button"><UsersRound size={15} />Add player</button><button className="button button-primary" onClick={confirmPlayers} type="button"><Check size={15} />Confirm players</button></div>
        </section>
      )}

      {session.workflowStep === "teams" && session.status !== "completed" && (
        <section className="workflow-panel">
          <div className="workflow-panel-heading"><div><p className="eyebrow">STEP 3 · TEAM GENERATION</p><h2>Build the doubles teams</h2><p>{attendingPlayers.length} confirmed players · four are needed for each match.</p></div>{sessionMatches.length === 0 && <button className="button button-secondary" onClick={() => updateSession({ playersConfirmed: false, workflowStep: "players" })} type="button"><Pencil size={14} />Edit players</button>}</div>
          {activeAttendees.length < 4 ? <div className="empty-state workflow-empty"><UsersRound size={18} /><strong>Four active confirmed players are needed</strong><p>Add or select more players for this session before building teams.</p><button className="button button-secondary" onClick={() => updateSession({ workflowStep: "players" })} type="button">Select players</button></div> : (
            <>
              <div className="workflow-team-actions">
                <button className="button button-secondary" onClick={() => generate("random")} type="button"><Dices size={15} />Auto generate random teams</button>
                <button className="button button-secondary" onClick={() => generate("balanced")} type="button"><Shuffle size={15} />Auto generate balanced teams</button>
                <button className="button button-secondary" onClick={startManualTeams} type="button"><UsersRound size={15} />Manual team selection</button>
              </div>
              {teamA.length === 2 && teamB.length === 2 && <div className="workflow-teams-board">
                {[{ team: "A" as const, ids: teamA }, { team: "B" as const, ids: teamB }].map(({ team, ids }) => <div className={`team-column team-${team.toLowerCase()}`} key={team}><div className="team-label"><span>TEAM {team}</span><strong>{ids.reduce((sum, id) => sum + (players.find((player) => player.id === id)?.skillRating ?? 0), 0)} skill</strong></div>{ids.map((playerId, index) => <div className="team-player-select" key={`${team}-${index}`}><span className="player-avatar">{playerInitials(playerName(playerId))}</span><PlayerSelect ariaLabel={`Team ${team} player ${index + 1}`} className="team-player-picker" onChange={(nextPlayerId) => editTeamPlayer(team, index, nextPlayerId)} options={activeAttendees.map((player) => ({ value: player.id, label: `${player.name} · ${player.skillRating}` }))} value={playerId} /></div>)}</div>)}
              </div>}
              <div className="workflow-actions"><span>Teams do not start a match until you confirm them.</span><button className="button button-primary" disabled={teamA.length !== 2 || teamB.length !== 2} onClick={confirmTeams} type="button"><Check size={15} />Confirm teams</button></div>
            </>
          )}
        </section>
      )}

      {session.workflowStep === "match_setup" && session.status !== "completed" && (
        <section className="workflow-panel">
          <div className="workflow-panel-heading"><div><p className="eyebrow">STEP 4 · MATCH {nextMatchNumber}</p><h2>Confirm player pairings</h2><p>Each player is paired with one opponent. Set the amount for each pairing.</p></div><button className="button button-secondary" onClick={() => updateSession({ workflowStep: "teams", draftBettingPairs: [] })} type="button"><Pencil size={14} />Change teams</button></div>
          <div className="workflow-match-teams"><div className="workflow-team-summary team-a"><span>TEAM A</span>{teamA.map((id) => <strong key={id}>{playerName(id)}</strong>)}</div><span className="workflow-versus">vs</span><div className="workflow-team-summary team-b"><span>TEAM B</span>{teamB.map((id) => <strong key={id}>{playerName(id)}</strong>)}</div></div>
          <div className="field workflow-bet-field"><label htmlFor="workflow-bet-amount">Amount per pairing (₹)</label><input id="workflow-bet-amount" inputMode="decimal" onChange={(event) => setBetAmountValue(event.target.value)} value={betAmount} /><span className="field-hint">Starts from the session default of {formatPaise(session.defaultBetPaise)}. Change it for this match if needed.</span></div>
          <div className="workflow-pairings-heading"><div><h3>Player pairings</h3><span>Check who is paired together. The amount is tracked for each pair.</span></div><button className="text-action" onClick={swapPairings} type="button"><RotateCcw size={13} />Swap opponents</button></div>
          <div className="workflow-pairing-list">{session.draftBettingPairs.map((pair, index) => (
            <div className="workflow-pairing-row" key={pair.id}>
              <span className="pair-number">{index + 1}</span>
              <PlayerSelect
                ariaLabel={`Pair ${index + 1} Team A player`}
                className="workflow-pairing-picker"
                onChange={(playerId) => changePair(index, "playerAId", playerId)}
                options={teamA.map((id) => ({ value: id, label: playerName(id) }))}
                value={pair.playerAId}
              />
              <span className="pair-vs">vs</span>
              <PlayerSelect
                ariaLabel={`Pair ${index + 1} Team B player`}
                className="workflow-pairing-picker"
                onChange={(playerId) => changePair(index, "playerBId", playerId)}
                options={teamB.map((id) => ({ value: id, label: playerName(id) }))}
                value={pair.playerBId}
              />
              <strong>{formatPaise(parseRupeesToPaise(betAmount) ?? pair.amountPaise)}</strong>
            </div>
          ))}</div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="workflow-actions"><button className="button button-secondary" onClick={() => updateSession({ workflowStep: "teams" })} type="button"><ArrowLeft size={14} />Back to teams</button><button className="button button-primary" onClick={startMatch} type="button"><Trophy size={15} />Start match {nextMatchNumber}</button></div>
        </section>
      )}

      {session.workflowStep === "result" && currentMatch && (
        <section className="workflow-panel result-panel">
          <div className="workflow-panel-heading"><div><p className="eyebrow">STEP 5 · MATCH {currentMatch.matchNumber} IN PROGRESS</p><h2>Who won?</h2><p>Choose the result. Cancelled matches do not create match payments.</p></div><span className="session-status status-active">Match live</span></div>
          <div className="workflow-match-teams"><div className="workflow-team-summary team-a"><span>TEAM A</span>{currentMatch.teamAPlayerIds.map((id) => <strong key={id}>{playerName(id)}</strong>)}</div><span className="workflow-versus">vs</span><div className="workflow-team-summary team-b"><span>TEAM B</span>{currentMatch.teamBPlayerIds.map((id) => <strong key={id}>{playerName(id)}</strong>)}</div></div>
          <div className="workflow-pairing-list result-pairings">{currentMatch.bettingPairs.map((pair, index) => <div className="workflow-pairing-row" key={pair.id}><span className="pair-number">{index + 1}</span><strong>{playerName(pair.playerAId)}</strong><span className="pair-vs">vs</span><strong>{playerName(pair.playerBId)}</strong><strong>{formatPaise(pair.amountPaise)}</strong></div>)}</div>
          <div className="workflow-winner-actions"><button className="winner-button winner-a" onClick={() => resolveMatch("A")} type="button"><Trophy size={17} /><span>Team A won</span><span className="winner-members">{currentMatch.teamAPlayerIds.map(playerName).join(" + ")}</span></button><button className="winner-button winner-b" onClick={() => resolveMatch("B")} type="button"><Trophy size={17} /><span>Team B won</span><span className="winner-members">{currentMatch.teamBPlayerIds.map(playerName).join(" + ")}</span></button></div>
          <SessionLiveOverview session={session} matches={sessionMatches} playerName={playerName} />
          <button className="abandoned-button" onClick={() => resolveMatch(null)} type="button">Abandoned / Cancelled</button>
        </section>
      )}

      {session.workflowStep === "next_match" && previousMatch && session.status !== "completed" && (
        <section className="workflow-panel next-match-panel">
          <div className="workflow-panel-heading"><div><p className="eyebrow">STEP 6 · MATCH {previousMatch.matchNumber} RESULT</p><h2>{previousMatch.status === "abandoned" ? "Match cancelled" : `Team ${previousMatch.winningTeam} won`}</h2><p>{previousMatch.status === "abandoned" ? "No match payments were created." : `Winning: Team ${previousMatch.winningTeam === "A" ? "A" : "B"} · ${previousMatch.winningTeam === "A" ? previousMatch.teamAPlayerIds.map(playerName).join(" + ") : previousMatch.teamBPlayerIds.map(playerName).join(" + ")} · Losing team: ${previousMatch.winningTeam === "A" ? previousMatch.teamBPlayerIds.map(playerName).join(" + ") : previousMatch.teamAPlayerIds.map(playerName).join(" + ")}.`}</p></div><span className={`session-status${previousMatch.status === "completed" ? " status-active" : ""}`}>{previousMatch.status === "completed" ? "Result saved" : "No payments"}</span></div>
          {previousMatch.status === "completed" && <div className="result-transaction-list">{calculateBettingTransactions(previousMatch).map((transaction) => <div className="result-transaction-row" key={`${transaction.matchId}-${transaction.fromPlayerId}-${transaction.toPlayerId}`}><span aria-label={`${playerName(transaction.fromPlayerId)} pays ${playerName(transaction.toPlayerId)}`} role="img"><strong>{playerName(transaction.fromPlayerId)}</strong><ArrowRight aria-hidden="true" className="transfer-arrow" size={14} /><strong>{playerName(transaction.toPlayerId)}</strong></span><b>{formatPaise(transaction.amountPaise)}</b></div>)}</div>}
          <SessionLiveOverview session={session} matches={sessionMatches} playerName={playerName} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="workflow-actions next-match-actions"><button className="button button-secondary" onClick={finishSession} type="button">End session</button><button className="button button-primary" onClick={startNextMatch} type="button"><Dices size={15} />Next match · #{nextMatchNumber}</button></div>
        </section>
      )}

      {session.status === "completed" || session.workflowStep === "summary" ? (
        <section className="workflow-panel session-summary-panel">
          <div className="workflow-panel-heading"><div><p className="eyebrow">SESSION COMPLETE</p><h2>{session.name} summary</h2><p>{sessionDate} · {sessionMatches.length} matches recorded · {session.playerIds.length} confirmed players</p></div><span className="session-status">Completed</span></div>
          <div className="summary-match-list"><h3>Match results and payments</h3>{sessionMatches.length === 0 ? <p className="summary-empty">No matches were played in this session.</p> : sessionMatches.map((match) => <MatchSummary key={match.id} match={match} playerName={playerName} />)}</div>
          <section className="summary-player-results"><div className="summary-section-heading"><h3>Player results</h3><span>Completed matches only · skill ratings stay manual</span></div><div className="summary-result-header"><span>Player</span><span>Skill</span><span>W–L</span><span>Win rate</span></div>{attendingPlayers.map((player) => { const stats = calculatePlayerStatistics(player.id, sessionMatches, [session], []); return <div className="summary-result-row" key={player.id}><strong>{player.name}</strong><span>{player.skillRating} / 5</span><span>{stats.wins}–{stats.losses}</span><b>{stats.winPercentage.toFixed(0)}%</b></div>; })}</section>
          <div className="summary-ledger-grid">
            <section><div className="summary-section-heading"><h3>Match balances</h3><span>Separate from court expenses</span></div>{attendingPlayers.map((player) => { const stats = calculatePlayerStatistics(player.id, sessionMatches, [], []); const net = bettingBalances.get(player.id) ?? 0; return <div className="summary-balance-row" key={player.id}><span>{player.name}</span><small>To receive {formatPaise(stats.bettingWonPaise)} · To pay {formatPaise(stats.bettingLostPaise)}</small><strong className={net > 0 ? "receivable" : net < 0 ? "payable" : ""}>{net > 0 ? "To receive " : net < 0 ? "To pay " : "Settled "}{formatPaise(Math.abs(net))}</strong></div>; })}<SuggestedTransfers title="Suggested match payments" payments={bettingSuggestions} playerName={playerName} /></section>
            <section><div className="summary-section-heading"><h3>Court expenses</h3><span>{formatPaise(session.courtCostPaise)} booked by {playerName(session.bookedByPlayerId)}</span></div>{session.playerIds.map((playerId) => { const share = courtShares[playerId] ?? 0; const isBooker = playerId === session.bookedByPlayerId; const paid = isBooker ? share : courtReceivedByPlayer.get(playerId) ?? 0; const due = isBooker ? 0 : Math.max(0, share - paid); return <div className="summary-balance-row" key={playerId}><span>{playerName(playerId)}</span><small>Share {formatPaise(share)} · paid {formatPaise(paid)}{isBooker ? " upfront" : ""}</small><strong className={due > 0 ? "payable" : "receivable"}>{due > 0 ? `To pay ${formatPaise(due)}` : "Settled"}</strong></div>; })}<SuggestedTransfers title="Court reimbursements" payments={courtSuggestions} playerName={playerName} /></section>
          </div>
          <div className="workflow-actions"><button className="button button-secondary" onClick={onBack} type="button"><ArrowLeft size={14} />All sessions</button></div>
        </section>
      ) : null}

      {endConfirmationOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEndConfirmationOpen(false);
          }}
        >
          <section aria-labelledby="end-session-title" aria-modal="true" className="modal" role="dialog">
            <div className="modal-heading">
              <div>
                <h2 id="end-session-title">End this session?</h2>
                <p>The session summary will open. You can still view match history.</p>
              </div>
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="modal-actions">
              <button className="button button-secondary" onClick={() => setEndConfirmationOpen(false)} type="button">Keep session open</button>
              <button className="button button-primary" onClick={confirmEndSession} type="button"><Check size={15} />End session</button>
            </div>
          </section>
        </div>
      )}

      {error && session.workflowStep !== "match_setup" && session.workflowStep !== "result" && session.workflowStep !== "next_match" && <p className="form-error workflow-error" role="alert">{error}</p>}
    </div>
  );
}

function SessionLiveOverview({ session, matches, playerName }: { session: BadmintonSession; matches: MatchRecord[]; playerName: (id: string) => string }) {
  const transactions = matches.flatMap((match) => calculateBettingTransactions(match));
  const balances = getBalances(transactions);
  return <section className="session-live-overview"><div className="live-overview-heading"><div><h3>Session at a glance</h3><span>{session.startTime}–{session.endTime} · {session.playerIds.length} confirmed players · {matches.filter((match) => match.status !== "in_progress").length} matches played</span></div>{matches.some((match) => match.status === "in_progress") && <strong>Match {matches.find((match) => match.status === "in_progress")?.matchNumber} in progress</strong>}</div><div className="live-overview-columns"><div><h4>Confirmed players · match balance</h4>{session.playerIds.map((id) => <div className="live-balance-row" key={id}><span>{playerName(id)}</span><strong className={(balances.get(id) ?? 0) > 0 ? "receivable" : (balances.get(id) ?? 0) < 0 ? "payable" : ""}>{(balances.get(id) ?? 0) > 0 ? "+" : ""}{formatPaise(balances.get(id) ?? 0)}</strong></div>)}</div><div><h4>Recent matches</h4>{matches.slice(-3).reverse().map((match) => <MatchSummary key={match.id} match={match} playerName={playerName} />)}</div></div><div className="live-betting-ledger"><h4>Match payments</h4>{transactions.length === 0 ? <p>No payments are recorded until a match has a winner.</p> : transactions.map((transaction) => <div className="live-balance-row" key={`${transaction.matchId}-${transaction.fromPlayerId}-${transaction.toPlayerId}`}><span>Match {matches.find((match) => match.id === transaction.matchId)?.matchNumber} · <span className="transfer-copy">{playerName(transaction.fromPlayerId)} → {playerName(transaction.toPlayerId)}</span></span><strong>{formatPaise(transaction.amountPaise)}</strong></div>)}</div></section>;
}

function MatchSummary({ match, playerName }: { match: MatchRecord; playerName: (id: string) => string }) {
  const transactions = calculateBettingTransactions(match);
  return <details className="workflow-match-summary"><summary><strong>Match {match.matchNumber}</strong><span>{match.status === "in_progress" ? "In progress" : match.status === "abandoned" ? "Cancelled" : `Team ${match.winningTeam} won`}</span></summary><div className="workflow-match-summary-body"><p>Team A: {match.teamAPlayerIds.map(playerName).join(" + ")}</p><p>Team B: {match.teamBPlayerIds.map(playerName).join(" + ")}</p>{match.bettingPairs.map((pair) => <p key={pair.id}>{playerName(pair.playerAId)} vs {playerName(pair.playerBId)} · {formatPaise(pair.amountPaise)}</p>)}{transactions.map((transaction) => <p className="transaction-detail" key={`${transaction.fromPlayerId}-${transaction.toPlayerId}`}>{playerName(transaction.fromPlayerId)} → {playerName(transaction.toPlayerId)} · {formatPaise(transaction.amountPaise)}</p>)}</div></details>;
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
          <span aria-label={`${playerName(payment.fromPlayerId)} pays ${playerName(payment.toPlayerId)}`} className="transfer-arrow" role="img"><ArrowRight aria-hidden="true" size={14} /></span>
          <strong>{playerName(payment.toPlayerId)}</strong>
          <b>{formatPaise(payment.amountPaise)}</b>
        </div>
      ))}
    </div>
  );
}
