"use client";

import { ArrowRight, BadgeIndianRupee, CalendarDays, Shuttlecock, Trophy, UsersRound } from "lucide-react";
import { useMemo } from "react";
import { SkillRating, Stat, type Section } from "@/components/ui-primitives";
import { formatPaise, formatSessionDate, type BadmintonSession } from "@/lib/finance";
import type { MatchRecord } from "@/lib/matches";
import { getPlayerInitials, skillNames, type Player } from "@/lib/players";
import {
  getBettingBalances,
  getBettingOutstandingPaise,
  getCourtOutstandingPaise,
  type BettingPayment,
} from "@/lib/settlement";
import { getLeaderboards } from "@/lib/statistics";

export default function DashboardPage({
  activePlayerCount,
  canManage,
  onCreateSession,
  onOpenSession,
  onNavigate,
  bettingPayments,
  matches,
  players,
  sessions,
}: {
  activePlayerCount: number;
  canManage: boolean;
  onCreateSession: () => void;
  onOpenSession: (sessionId: string) => void;
  onNavigate: (section: Section) => void;
  bettingPayments: BettingPayment[];
  matches: MatchRecord[];
  players: Player[];
  sessions: BadmintonSession[];
}) {
  const activePlayers = useMemo(() => players.filter((player) => player.isActive), [players]);
  const completedMatches = useMemo(() => matches.filter((match) => match.status === "completed"), [matches]);
  const leaders = useMemo(
    () => getLeaderboards(activePlayers.map((player) => player.id), matches, sessions, bettingPayments),
    [activePlayers, matches, sessions, bettingPayments],
  );
  const totalOutstandingPaise = useMemo(
    () => getCourtOutstandingPaise(sessions) + getBettingOutstandingPaise(getBettingBalances(matches, bettingPayments)),
    [sessions, matches, bettingPayments],
  );

  const openSession = useMemo(
    () => [...sessions]
      .filter((session) => session.status === "active" || session.status === "scheduled")
      .sort((a, b) => (a.status === "active" ? -1 : 1) - (b.status === "active" ? -1 : 1)
        || `${b.sessionDate}T${b.startTime}`.localeCompare(`${a.sessionDate}T${a.startTime}`))[0] ?? null,
    [sessions],
  );

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">COURTSIDE SCOREBOOK</p>
          <h1>DASHBOARD</h1>
          <p>Your badminton group at a glance.</p>
        </div>
        <button className="button button-secondary" onClick={() => onNavigate("players")} type="button">
          <UsersRound size={15} />Players
        </button>
      </div>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">BADMINTON, ACCOUNTED FOR</p>
          <h1>MORE COURT TIME.<br />LESS SCOREKEEPING.</h1>
          <p>Keep attendance, doubles pairings, and individual bets crystal clear across every game.</p>
          <div className="hero-actions">
            {canManage ? (
              <button className="button button-primary" onClick={onCreateSession} type="button">
                <CalendarDays size={16} />Create a session
              </button>
            ) : (
              <button className="button button-primary" onClick={() => onNavigate("sessions")} type="button">
                <CalendarDays size={16} />View sessions
              </button>
            )}
            {openSession && (
              <button className="button button-ink-outline" onClick={() => onOpenSession(openSession.id)} type="button">
                {openSession.status === "active" ? "Resume live session" : "Open next session"}
                <ArrowRight size={15} />
              </button>
            )}
          </div>
        </div>
        <div className="hero-mark" aria-hidden="true"><Shuttlecock /></div>
      </section>

      {openSession && (
        <button className="live-session-banner" onClick={() => onOpenSession(openSession.id)} type="button">
          <div>
            <span className={`session-status status-${openSession.status}`}>
              {openSession.status === "active" ? "Live now" : "Scheduled"}
            </span>
            <strong>{openSession.name}</strong>
            <span>{formatSessionDate(openSession.sessionDate)} · {openSession.startTime}–{openSession.endTime} · {openSession.playerIds.length} players</span>
          </div>
          <span className="banner-cta">
            {openSession.status === "active" ? "Continue" : "Setup"}
            <ArrowRight size={15} />
          </span>
        </button>
      )}

      <section aria-label="Group overview" className="stats-strip">
        <Stat label="Active players" value={activePlayerCount} detail={`${players.length} on roster`} />
        <Stat label="Sessions" value={sessions.length} detail={sessions.length ? "In your group" : "No sessions yet"} />
        <Stat label="Matches played" value={completedMatches.length} detail={completedMatches.length ? "Completed results" : "No results yet"} />
        <Stat label="Outstanding" value={formatPaise(totalOutstandingPaise)} detail="Court + match bets" />
      </section>

      <div className="dashboard-lower">
        <section className="scorebook-section">
          <div className="section-title-row">
            <div><h2>PLAYER ROSTER</h2><p>{activePlayerCount} active in the group</p></div>
            <button className="button button-quiet" onClick={() => onNavigate("players")} type="button">
              View all <ArrowRight size={14} />
            </button>
          </div>
          {activePlayers.length === 0 ? (
            <div className="empty-state">
              <UsersRound size={18} />
              <strong>Your roster starts here</strong>
              <p>Create a session or add players to build doubles teams.</p>
              {canManage && <button className="button button-secondary" onClick={onCreateSession} type="button">Create a session</button>}
            </div>
          ) : (
            <div className="roster-preview">
              {activePlayers.slice(0, 4).map((player) => (
                <div className="roster-line" key={player.id}>
                  <span className="player-avatar">{getPlayerInitials(player.name)}</span>
                  <span className="roster-name">{player.name}</span>
                  <SkillRating rating={player.skillRating} />
                  <span className="skill-label">{skillNames[player.skillRating]}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="scorebook-section">
          <div className="section-title-row">
            <div><h2>QUICK ACTIONS</h2><p>Jump right into the court</p></div>
          </div>
          <div className="quick-actions">
            {canManage && (
              <button className="quick-action" onClick={onCreateSession} type="button">
                <span className="quick-icon"><CalendarDays size={17} /></span>
                <span className="quick-title">Create a session<span className="quick-description">Set court cost and confirm players</span></span>
                <ArrowRight size={15} />
              </button>
            )}
            <button className="quick-action" onClick={() => onNavigate("matches")} type="button">
              <span className="quick-icon"><Trophy size={17} /></span>
              <span className="quick-title">Match history<span className="quick-description">See winners and pair payouts</span></span>
              <ArrowRight size={15} />
            </button>
            <button className="quick-action" onClick={() => onNavigate("settlement")} type="button">
              <span className="quick-icon"><BadgeIndianRupee size={17} /></span>
              <span className="quick-title">Group balances<span className="quick-description">Court split and match settlements</span></span>
              <ArrowRight size={15} />
            </button>
          </div>
        </section>
      </div>

      <section className="dashboard-leaderboard">
        <div className="section-title-row"><div><h2>PLAYER LEADERS</h2><p>Results, not ratings. Skill levels stay manual.</p></div></div>
        {completedMatches.length === 0 ? (
          <div className="leaderboard-empty">Leaderboards appear after the group records its first completed match.</div>
        ) : (
          <div className="leaderboard-grid">
            <div className="leaderboard-item">
              <span>Most wins</span>
              <strong>{leaders.mostWins ? players.find((player) => player.id === leaders.mostWins?.playerId)?.name : "—"}</strong>
              <small>{leaders.mostWins ? `${leaders.mostWins.wins} wins` : "No wins yet"}</small>
            </div>
            <div className="leaderboard-item">
              <span>Best win rate</span>
              <strong>{leaders.bestWinPercentage ? players.find((player) => player.id === leaders.bestWinPercentage?.playerId)?.name : "—"}</strong>
              <small>{leaders.bestWinPercentage ? `${leaders.bestWinPercentage.winPercentage.toFixed(0)}% · ${leaders.bestWinPercentage.matchesPlayed} matches` : "Requires 3 matches"}</small>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
