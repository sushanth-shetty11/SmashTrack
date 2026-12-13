"use client";

import {
  ArrowLeft,
  ArrowUpDown,
  CalendarDays,
  Check,
  ChevronDown,
  AlertTriangle,
  Eye,
  Flag,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  UserPlus,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useMemo, useState } from "react";
import EmptyState from "@/components/empty-state";
import ConfirmDialog from "@/components/confirm-dialog";
import PlayerStatsReport from "@/components/player-stats-report";
import PlayerSuggestionInput from "@/components/player-suggestion-input";
import SessionMatchScreen, { describeStanding, type StandingRow } from "@/components/session-match-screen";
import SessionSummaryView from "@/components/session-summary-view";
import { useCollapseOnScroll } from "@/hooks/use-collapse-on-scroll";
import { useScrolledDown } from "@/hooks/use-scroll-direction";
import type { ToastTone } from "@/hooks/use-toast";
import {
  formatPaise,
  formatSessionDate,
  splitCourtCost,
  type BadmintonSession,
} from "@/lib/finance";
import {
  formatPairNames,
  getMatchFormat,
  getMatchStakePerPlayerPaise,
  getSessionMatchCounts,
  summarizeGameScores,
  type MatchRecord,
} from "@/lib/matches";
import type { SessionMatchRouteView } from "@/lib/navigation";
import type { Player } from "@/lib/players";
import type { BettingPayment } from "@/lib/settlement";
import { calculatePlayerStatistics, summarizeMatchBetting } from "@/lib/statistics";

type ActiveMatchView = SessionMatchRouteView;

/** Session workspace: Check-in, Players balance strip, Matches (#1->#N + floating Add Match FAB), and full-screen Player Log. */
export default function SessionWorkflow({
  canManage = true,
  session,
  players,
  matches,
  matchView,
  playerViewId,
  bettingPayments = [],
  onBack,
  onChangeMatchView,
  onChangePlayerView,
  onAddInlinePlayer,
  onEditPlayer,
  onEditSession,
  onRequestDeletePlayer,
  onUpdateSession,
  onStartMatch,
  onResolveMatch,
  onUpdateMatch,
  onDeleteMatch,
  onEndSession,
  onDeleteSummary,
  onRecordCourtPayment,
  onUndoCourtPayment,
  onRecordSettlement,
  onUndoSettlement,
  onNotify,
}: {
  canManage?: boolean;
  session: BadmintonSession;
  players: Player[];
  matches: MatchRecord[];
  matchView: ActiveMatchView;
  playerViewId: string | null;
  bettingPayments?: BettingPayment[];
  onBack: () => void;
  onChangeMatchView: (view: ActiveMatchView, historyMode?: "push" | "replace") => void;
  onChangePlayerView: (playerId: string | null) => void;
  onAddInlinePlayer: (name: string) => { ok: true; player: Player } | { ok: false; error: string };
  onAddPlayer: () => void;
  onEditPlayer: (player: Player) => void;
  onEditSession: () => void;
  onRequestDeletePlayer: (player: Player) => void;
  onUpdateSession: (session: BadmintonSession) => boolean | Promise<boolean>;
  onStartMatch: (sessionId: string, match: MatchRecord) => { ok: true } | { ok: false; error: string } | Promise<{ ok: true } | { ok: false; error: string }>;
  onResolveMatch: (sessionId: string, match: MatchRecord) => boolean | Promise<boolean>;
  onUpdateMatch: (match: MatchRecord) => boolean | Promise<boolean>;
  onDeleteMatch: (matchId: string) => boolean | Promise<boolean>;
  onEndSession: (sessionId: string) => boolean | Promise<boolean>;
  onDeleteSummary: (sessionId: string) => boolean | Promise<boolean>;
  onRecordCourtPayment: (sessionId: string, fromPlayerId: string, amountPaise: number) => boolean | Promise<boolean>;
  onUndoCourtPayment: (sessionId: string, paymentId: string) => boolean | Promise<boolean>;
  onRecordSettlement: (
    fromPlayerId: string,
    toPlayerId: string,
    amountPaise: number,
    settlementType?: "betting" | "combined",
  ) => boolean | Promise<boolean>;
  onUndoSettlement: (settlementId: string) => boolean | Promise<boolean>;
  onNotify: (message: string, tone?: ToastTone) => void;
}) {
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
  const liveMatches = useMemo(
    () => sessionMatches.filter((match) => match.status === "in_progress"),
    [sessionMatches],
  );
  const completedMatches = useMemo(
    () => sessionMatches.filter((match) => match.status === "completed"),
    [sessionMatches],
  );
  const livePlayerIds = useMemo(
    () => new Set(liveMatches.flatMap((match) => [...match.teamAPlayerIds, ...match.teamBPlayerIds])),
    [liveMatches],
  );

  const [matchSort, setMatchSort] = useState<"asc" | "desc">("asc");
  // The floating "Add match" button shrinks to an icon while scrolling down.
  const fabCompact = useScrolledDown();
  const sortedMatches = useMemo(
    () => [
      ...liveMatches,
      ...[...sessionMatches]
        .filter((match) => match.status !== "in_progress")
        .sort((a, b) => matchSort === "asc" ? a.matchNumber - b.matchNumber : b.matchNumber - a.matchNumber),
    ],
    [liveMatches, matchSort, sessionMatches],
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

  const bettingStats = useMemo(() => summarizeMatchBetting(sessionMatches), [sessionMatches]);
  const winCounts = useMemo(() => {
    const wins = new Map<string, number>();
    for (const id of session.playerIds) wins.set(id, 0);
    for (const match of completedMatches) {
      const winners = match.winningTeam === "A" ? match.teamAPlayerIds : match.teamBPlayerIds;
      for (const id of winners) {
        wins.set(id, (wins.get(id) ?? 0) + 1);
      }
    }
    return wins;
  }, [completedMatches, session.playerIds]);

  const standingsRows: StandingRow[] = useMemo(
    () => [...attendingPlayers]
      .map((player) => {
        const played = matchCounts.get(player.id) ?? 0;
        const wins = winCounts.get(player.id) ?? 0;
        return {
          playerId: player.id,
          name: player.name,
          matchesPlayed: played,
          wins,
          losses: Math.max(0, played - wins),
          netPaise: bettingStats.netBalances.get(player.id) ?? 0,
        };
      })
      .sort((a, b) => b.netPaise - a.netPaise || b.wins - a.wins || a.matchesPlayed - b.matchesPlayed || a.name.localeCompare(b.name)),
    [attendingPlayers, bettingStats.netBalances, matchCounts, winCounts],
  );
  const maxNetPaise = Math.max(100, ...standingsRows.map((row) => Math.abs(row.netPaise)));


  const [showAddPlayerInput, setShowAddPlayerInput] = useState(false);
  // Collapsed by default: the matches are the main content here. It folds itself away again on scroll.
  const [playersOpen, setPlayersOpen] = useState(false);
  const collapsePlayers = useCallback(() => {
    setPlayersOpen(false);
    setShowAddPlayerInput(false);
  }, []);
  useCollapseOnScroll(playersOpen, collapsePlayers);
  const [inlinePlayerName, setInlinePlayerName] = useState("");
  const [inlinePlayerError, setInlinePlayerError] = useState("");
  const [error, setError] = useState("");
  const [endConfirmationOpen, setEndConfirmationOpen] = useState(false);
  const [deleteSummaryOpen, setDeleteSummaryOpen] = useState(false);

  // Suggest unused active players already in the shared group roster so existing players are reused cleanly.
  const leftOutRosterPlayers = useMemo(() => {
    const query = inlinePlayerName.trim().toLocaleLowerCase();
    return players
      .filter((p) => p.isActive && !session.playerIds.includes(p.id))
      .filter((p) => !query || p.name.toLocaleLowerCase().includes(query))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [inlinePlayerName, players, session.playerIds]);

  const sessionDate = formatSessionDate(session.sessionDate);
  const isCheckInStep = !session.playersConfirmed && session.status !== "completed" && sessionMatches.length === 0;
  const isSummaryView = session.status === "completed" || session.workflowStep === "summary";
  const nextMatchNumber = sessionMatches.reduce((max, match) => Math.max(max, match.matchNumber), 0) + 1;

  async function updateSession(patch: Partial<BadmintonSession>) {
    if (!canManage) return false;
    const updated = { ...session, ...patch };
    if (!(await onUpdateSession(updated))) {
      setError("Could not save this change. Try again.");
      return false;
    }
    setError("");
    return true;
  }

  function toggleAttendancePlayer(playerId: string) {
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

  function handleSelectExistingRosterPlayer(player: Player) {
    if (!canManage || session.playerIds.includes(player.id)) return;
    setInlinePlayerError("");
    setInlinePlayerName("");
    setShowAddPlayerInput(false);
    void updateSession({
      playerIds: [...session.playerIds, player.id],
    });
    onNotify(`Added ${player.name} from roster.`);
  }

  function handleQuickAddPlayer() {
    if (!canManage) return;
    const res = onAddInlinePlayer(inlinePlayerName);
    if (!res.ok) {
      setInlinePlayerError(res.error);
      return;
    }
    setInlinePlayerError("");
    setInlinePlayerName("");
    setShowAddPlayerInput(false);
    if (!session.playerIds.includes(res.player.id)) {
      void updateSession({
        playerIds: [...session.playerIds, res.player.id],
      });
    }
    onNotify(`Added ${res.player.name}.`);
  }

  async function confirmPlayers() {
    if (!canManage) return;
    if (!session.playerIds.includes(session.bookedByPlayerId) || session.playerIds.length === 0) {
      setError("The court booker must be included.");
      return;
    }
    const saved = await updateSession({
      playersConfirmed: true,
      workflowStep: "teams",
      lastMatchFormat: session.lastMatchFormat ?? "2v2",
      draftTeamAPlayerIds: [],
      draftTeamBPlayerIds: [],
      draftBettingPairs: [],
    });
    if (saved) {
      onNotify(`${session.playerIds.length} player${session.playerIds.length === 1 ? "" : "s"} confirmed.`);
    }
  }

  async function confirmEndSession() {
    if (!canManage) return;
    if (liveMatches.length > 0) {
      setEndConfirmationOpen(false);
      setError("Finish or remove live matches before ending.");
      return;
    }
    if (!(await onEndSession(session.id))) {
      setError("Could not end the session. Try again.");
      return;
    }
    setError("");
    setEndConfirmationOpen(false);
    onChangeMatchView(null, "replace");
    onNotify(`Ended “${session.name}”.`);
  }

  async function confirmDeleteSummary() {
    if (!canManage) return;
    setDeleteSummaryOpen(false);
    if (!(await onDeleteSummary(session.id))) {
      setError("Could not delete this session summary. Try again.");
      return;
    }
    onNotify(`Deleted “${session.name}” summary.`, "info");
  }

  // Full-screen Session Player Log route (`/sessions/<id>/players/<playerId>`)
  if (playerViewId && !isSummaryView && !isCheckInStep) {
    const inspectedPlayer = playerMap.get(playerViewId) ?? null;
    const inspectedStats = inspectedPlayer
      ? calculatePlayerStatistics(inspectedPlayer.id, sessionMatches, [session], [])
      : null;

    return (
      <div className="session-workflow player-log-screen">
        <div className="screen-back-bar">
          <button className="flat-back-btn" onClick={() => onChangePlayerView(null)} type="button">
            <ArrowLeft size={16} />Back
          </button>
        </div>
        {inspectedPlayer && inspectedStats ? (
          <section className="workflow-panel compact-panel">
            <div className="compact-panel-head">
              <div>
                <h1>{inspectedPlayer.name}</h1>
                <p className="compact-sub">{session.name} · Player log</p>
              </div>
            </div>
            <PlayerStatsReport
              matches={sessionMatches}
              netLabel="Session stand"
              netPaise={bettingStats.netBalances.get(inspectedPlayer.id) ?? 0}
              playerId={inspectedPlayer.id}
              playerName={playerName}
              stats={inspectedStats}
            />
          </section>
        ) : (
          <section className="workflow-panel compact-panel">
            <h2>Player not found</h2>
            <p className="compact-sub">This player is not in {session.name}.</p>
          </section>
        )}
      </div>
    );
  }

  // Separate Match Screen route (`/sessions/<id>/matches/new` or `/matches/<matchId>`)
  if (matchView && !isSummaryView && !isCheckInStep) {
    const focusedMatch = matchView.mode === "match"
      ? sessionMatches.find((match) => match.id === matchView.matchId) ?? null
      : null;
    return (
      <div className="session-workflow">
        <SessionMatchScreen
          activeAttendees={activeAttendees}
          canManage={canManage}
          focusedMatch={focusedMatch}
          matchCounts={matchCounts}
          mode={matchView.mode}
          onBackToSession={() => onChangeMatchView(null)}
          onViewPlayer={onChangePlayerView}
          onDeleteMatch={onDeleteMatch}
          onMatchCreated={(matchId) => onChangeMatchView({ mode: "match", matchId }, "replace")}
          onNotify={onNotify}
          onResolveMatch={onResolveMatch}
          onSelectNewMatch={() => onChangeMatchView({ mode: "new" })}
          onStartMatch={onStartMatch}
          onUpdateMatch={onUpdateMatch}
          onUpdateSession={updateSession}
          playerMap={playerMap}
          session={session}
          sessionMatches={sessionMatches}
          standingsRows={standingsRows}
        />
      </div>
    );
  }

  return (
    <div className={`session-workflow compact-flow${!isSummaryView && !isCheckInStep ? " has-floating-fab" : ""}`}>
      <header className={`session-workflow-header compact${isSummaryView ? " is-summary-topbar" : ""}`}>
        <div className="workflow-header-top compact">
          <button className="flat-back-btn" onClick={onBack} type="button">
            <ArrowLeft size={16} />Back
          </button>
          <div className="header-right-compact">
            <span className={`session-status status-${session.status}`}>
              {session.status === "active" ? "Live" : session.status}
            </span>
            {canManage && !isSummaryView && session.status !== "cancelled" && (
              <button aria-label="Edit session details" className="icon-button" onClick={onEditSession} title="Edit session details" type="button">
                <Pencil size={15} />
              </button>
            )}
          </div>
        </div>
        {!isSummaryView && (
          <div className="workflow-title-row compact">
            <div>
              <h1>{session.name}</h1>
              <p>
                <CalendarDays size={13} />
                {sessionDate} · {session.startTime}–{session.endTime} · ₹{Math.round(session.courtCostPaise / 100)} court
              </p>
            </div>
          </div>
        )}
      </header>

      {!canManage && session.status !== "completed" && (
        <div className="local-notice viewer-notice" role="status">
          <Eye size={15} />
          <span><strong>Viewer mode.</strong> Read-only access.</span>
        </div>
      )}

      {/* CHECK-IN BEFORE SESSION STARTS */}
      {isCheckInStep && (
        <section className="workflow-panel compact-panel">
          <div className="compact-panel-head">
            <div>
              <h2>Playing today</h2>
              <p className="compact-sub">Select players for this session.</p>
            </div>
            <span className="selection-count">{session.playerIds.length} in</span>
          </div>
          <div className="workflow-player-list">
            {players.map((player) => {
              const isSelected = session.playerIds.includes(player.id);
              const isBooker = player.id === session.bookedByPlayerId;
              return (
                <div className={`workflow-player compact${isSelected ? " is-selected" : ""}${player.isActive ? "" : " is-inactive"}`} key={player.id}>
                  <label className="workflow-player-select">
                    <input
                      checked={isSelected}
                      disabled={!canManage || !player.isActive || isBooker}
                      onChange={() => toggleAttendancePlayer(player.id)}
                      type="checkbox"
                    />
                    <span className="workflow-player-copy">
                      <strong>{player.name}{isBooker ? " · Booker" : ""}</strong>
                      <small>{player.isActive ? (isSelected ? "Playing" : "Tap to add") : "Inactive"}</small>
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
            <>
              <div className="inline-add-player-row compact">
                <input
                  aria-label="Add new player to session"
                  maxLength={40}
                  onChange={(event) => {
                    setInlinePlayerName(event.target.value);
                    if (inlinePlayerError) setInlinePlayerError("");
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      handleQuickAddPlayer();
                    }
                  }}
                  placeholder="+ Add a new player…"
                  value={inlinePlayerName}
                />
                <button className="button button-secondary" onClick={handleQuickAddPlayer} type="button">
                  <UserPlus size={14} />Add
                </button>
              </div>
              {inlinePlayerError && <p className="form-error" role="alert">{inlinePlayerError}</p>}
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="workflow-actions compact">
                <button className="button button-primary full-width-cta" onClick={confirmPlayers} type="button">
                  <Check size={15} />Start session ({session.playerIds.length})
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/* INSIDE SESSION: COMPACT PLAYERS STRIP + ROSTER SUGGESTIONS + MATCHES + FLOATING ADD MATCH */}
      {!isCheckInStep && !isSummaryView && (
        <>
          <section className="workflow-panel compact-panel" aria-label="Session players">
            <div className="compact-panel-head">
              <h2 className="pc-title">
                <button
                  aria-controls="session-players-body"
                  aria-expanded={playersOpen}
                  className="pc-toggle"
                  onClick={() => (playersOpen ? collapsePlayers() : setPlayersOpen(true))}
                  type="button"
                >
                  <span>Players ({standingsRows.length})</span>
                  <ChevronDown aria-hidden="true" className={`pc-chevron${playersOpen ? " is-open" : ""}`} size={16} />
                </button>
              </h2>
              {canManage && (
                <button
                  className="flat-text-action"
                  onClick={() => {
                    setPlayersOpen(true);
                    setShowAddPlayerInput((prev) => !prev);
                  }}
                  type="button"
                >
                  <UserPlus size={13} />{showAddPlayerInput ? "Close" : "+ Player"}
                </button>
              )}
            </div>

            {!playersOpen && (
              <ul aria-label="Net balance per player" className="pc-summary">
                {[...standingsRows]
                  .sort((x, y) => y.netPaise - x.netPaise || x.name.localeCompare(y.name))
                  .map((row) => (
                    <li className={`pc-pill ${row.netPaise > 0 ? "is-up" : row.netPaise < 0 ? "is-down" : "is-even"}`} key={row.playerId}>
                      <span className="pc-pill-name">{row.name}</span>
                      <b>{describeStanding(row.netPaise).shortAmount}</b>
                    </li>
                  ))}
              </ul>
            )}

            <AnimatePresence initial={false}>
              {playersOpen && (
                <motion.div
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  id="session-players-body"
                  initial={{ opacity: 0, height: 0 }}
                  style={{ overflow: "hidden" }}
                  transition={{ duration: 0.2 }}
                >
            <AnimatePresence initial={false}>
              {showAddPlayerInput && canManage && (
                <motion.div
                  animate={{ opacity: 1, height: "auto" }}
                  className="add-player-drawer"
                  exit={{ opacity: 0, height: 0 }}
                  initial={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.18 }}
                >
                  <PlayerSuggestionInput
                    ariaLabel="Add player to session"
                    availablePlayers={leftOutRosterPlayers}
                    error={inlinePlayerError}
                    onChange={(next) => {
                      setInlinePlayerName(next);
                      if (inlinePlayerError) setInlinePlayerError("");
                    }}
                    onPickExisting={handleSelectExistingRosterPlayer}
                    onSubmitNew={handleQuickAddPlayer}
                    placeholder="Type player name or pick from roster…"
                    showAllWhenEmpty
                    value={inlinePlayerName}
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <ul className="pc-list" aria-label="Net per player">
              {[...standingsRows]
                .sort((x, y) => y.netPaise - x.netPaise || x.name.localeCompare(y.name))
                .map((row) => {
                  const standing = describeStanding(row.netPaise);
                  return (
                    <li className="pc-chip" key={row.playerId}>
                      <button
                        className="pc-open"
                        onClick={() => onChangePlayerView(row.playerId)}
                        title={`${row.name}: ${row.wins}W–${row.losses}L`}
                        type="button"
                      >
                        <span>
                          <span className="pc-name-text">{row.name}</span>
                          {livePlayerIds.has(row.playerId) && <i aria-label="On court" className="pc-live" />}
                        </span>
                        <em className="pc-record">{row.wins}W–{row.losses}L</em>
                        <span aria-hidden="true" className="pc-bar">
                          {row.netPaise !== 0 && (
                            <span
                              className={`is-${standing.tone}`}
                              style={{ width: `${Math.max(8, Math.round((Math.abs(row.netPaise) / maxNetPaise) * 100))}%` }}
                            />
                          )}
                        </span>
                        <b className={`is-${standing.tone}`}>{standing.shortAmount}</b>
                      </button>
                    </li>
                  );
                })}
            </ul>
                </motion.div>
              )}
            </AnimatePresence>
          </section>

          <section className="workflow-panel compact-panel session-matches-panel" aria-label="Session matches">
            <div className="compact-panel-head">
              <h2>Matches ({sessionMatches.length})</h2>
              {sessionMatches.length > 1 && (
                <button
                  className="flat-text-action"
                  onClick={() => setMatchSort((prev) => (prev === "asc" ? "desc" : "asc"))}
                  type="button"
                >
                  <ArrowUpDown size={12} />{matchSort === "asc" ? "#1 → #N" : "#N → #1"}
                </button>
              )}
            </div>

            {error && <p className="form-error" role="alert">{error}</p>}

            {sortedMatches.length === 0 ? (
              <EmptyState
                description={`Tap Add match below to pick teams and start Match #${nextMatchNumber}.`}
                icon={Trophy}
                title="No matches yet"
              />
            ) : (
              <div className="session-match-cards compact">
                {sortedMatches.map((match) => {
                  const teamANames = formatPairNames(match.teamAPlayerIds, playerName);
                  const teamBNames = formatPairNames(match.teamBPlayerIds, playerName);
                  const format = getMatchFormat(match);
                  const stake = getMatchStakePerPlayerPaise(match);
                  const isLive = match.status === "in_progress";
                  const isWon = match.status === "completed";
                  const gSummary = summarizeGameScores(match.gameScores);
                  const games = match.gameScores ?? [];
                  const scoreDisagrees = Boolean(gSummary?.winnerHint && match.winningTeam && gSummary.winnerHint !== match.winningTeam);

                  return (
                    <button
                      className={`mc ${isLive ? "mc-live" : isWon ? "mc-done" : "mc-removed"}`}
                      key={match.id}
                      onClick={() => onChangeMatchView({ mode: "match", matchId: match.id })}
                      type="button"
                    >
                      <div className="mc-top">
                        <span className="mc-meta">Match #{match.matchNumber} · {format} · {new Date(match.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>
                        <span className={`session-status ${isLive ? "status-active" : isWon ? "status-completed" : "status-cancelled"}`}>
                          {isLive ? "Live" : isWon ? "Final" : "Removed"}
                        </span>
                      </div>

                      <div className="mc-teams">
                        {(["A", "B"] as const).map((side) => {
                          const names = side === "A" ? teamANames : teamBNames;
                          const won = isWon && match.winningTeam === side;
                          const lost = isWon && match.winningTeam !== side;
                          return (
                            <div className={`mc-team side-${side.toLowerCase()}${won ? " is-winner" : ""}${lost ? " is-loser" : ""}`} key={side}>
                              <i aria-hidden="true" className="mc-dot" />
                              <span className="mc-names">
                                {names}
                                {won && <Trophy aria-hidden="true" className="mc-trophy" size={13} />}
                              </span>
                              {games.length > 0 && (
                                <span className="mc-points" aria-label={`Game points for Team ${side}`}>
                                  {games.map((game) => {
                                    const mine = side === "A" ? game.teamAPoints : game.teamBPoints;
                                    const theirs = side === "A" ? game.teamBPoints : game.teamAPoints;
                                    return <span className={mine > theirs ? "is-game-won" : undefined} key={game.gameNumber}>{mine}</span>;
                                  })}
                                </span>
                              )}
                              {won && <span className="mc-money is-won">{stake > 0 ? `+${formatPaise(stake)}` : "Won"}</span>}
                              {lost && <span className="mc-money is-lost">{stake > 0 ? `−${formatPaise(stake)}` : "Lost"}</span>}
                            </div>
                          );
                        })}
                      </div>

                      {isLive && <p className="mc-note mc-note-live">Tap to record the winner</p>}
                      {isWon && scoreDisagrees && gSummary && (
                        <p className="mc-note mc-note-warn">
                          <AlertTriangle aria-hidden="true" size={13} />
                          Games favour Team {gSummary.winnerHint} ({gSummary.gamesLabel}), but Team {match.winningTeam} is marked the winner.
                        </p>
                      )}
                      {!isLive && !isWon && <p className="mc-note">Removed · ₹0</p>}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {canManage && !isCheckInStep && session.status === "active" && (
            <button
              className="end-session-link"
              disabled={liveMatches.length > 0}
              onClick={() => setEndConfirmationOpen(true)}
              title={liveMatches.length > 0 ? "Finish the live match first" : "Review results and settle up"}
              type="button"
            >
              <Flag size={13} />End session
            </button>
          )}

          {/* Floating Add Match Button accessible while scrolling */}
          {canManage && liveMatches.length < 2 && session.status !== "cancelled" && (
            <motion.button
              aria-label={`Add match #${nextMatchNumber}`}
              className={`floating-add-match-fab${fabCompact ? " is-compact" : ""}`}
              onClick={() => onChangeMatchView({ mode: "new" })}
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.95 }}
            >
              <Plus size={18} /><span className="fab-label">Add match</span>
            </motion.button>
          )}
        </>
      )}

      {isSummaryView && (
        <SessionSummaryView
          bettingPayments={bettingPayments}
          canDeleteSummary={canManage}
          canManage={canManage}
          matches={sessionMatches}
          onCopyCode={(code) => onNotify(`Summary code ${code} copied.`)}
          onDeleteSummary={() => setDeleteSummaryOpen(true)}
          onRecordCourtPayment={onRecordCourtPayment}
          onRecordSettlement={onRecordSettlement}
          onUndoCourtPayment={onUndoCourtPayment}
          onUndoSettlement={onUndoSettlement}
          players={players}
          session={session}
        />
      )}

      <ConfirmDialog
        confirmLabel="Delete summary"
        description={`Delete “${session.name}” along with its matches, court reimbursements, and all settlements it was involved in?`}
        onCancel={() => setDeleteSummaryOpen(false)}
        onConfirm={() => void confirmDeleteSummary()}
        open={deleteSummaryOpen}
        title="Delete session summary?"
        tone="danger"
      />

      {/* Pre-End Session Overview Modal */}
      {endConfirmationOpen && (() => {
        const completedCount = sessionMatches.filter((m) => m.status === "completed").length;
        const courtShares = session.playerIds.length > 0 ? splitCourtCost(session.courtCostPaise, session.playerIds) : {};
        return (
          <div className="modal-backdrop" onClick={() => setEndConfirmationOpen(false)}>
            <motion.section
              animate={{ opacity: 1, scale: 1, y: 0 }}
              aria-labelledby="end-overview-title"
              aria-modal="true"
              className="modal session-modal pre-end-overview-modal"
              initial={{ opacity: 0, scale: 0.98, y: 18 }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              transition={{ damping: 28, stiffness: 360, type: "spring" }}
            >
              <div className="modal-heading">
                <div>
                  <p className="eyebrow">END SESSION OVERVIEW</p>
                  <h2 id="end-overview-title">Ready to wrap up?</h2>
                  <p>{session.name} · {completedCount} match{completedCount === 1 ? "" : "es"} · {formatPaise(session.courtCostPaise)} court</p>
                </div>
              </div>
              <div className="modal-scroll-body">
                <div className="pre-end-player-list">
                  {standingsRows.map((row) => {
                    const standing = describeStanding(row.netPaise);
                    const courtShare = courtShares[row.playerId] ?? 0;
                    const isBooker = row.playerId === session.bookedByPlayerId;
                    return (
                      <div className="pre-end-player-row" key={row.playerId}>
                        <div>
                          <strong>{row.name}</strong>
                          <small>{row.wins}W–{row.losses}L · {isBooker ? "Booked court" : `Court ${formatPaise(courtShare)}`}</small>
                        </div>
                        <span className={`glance-amount is-${standing.tone}`}>
                          {row.netPaise === 0 ? "₹0" : standing.shortAmount}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="modal-actions">
                <button className="button button-secondary" onClick={() => setEndConfirmationOpen(false)} type="button">
                  Keep playing
                </button>
                <button className="button button-primary" onClick={() => void confirmEndSession()} type="button">
                  <Check size={15} />Confirm &amp; End
                </button>
              </div>
            </motion.section>
          </div>
        );
      })()}
    </div>
  );
}
