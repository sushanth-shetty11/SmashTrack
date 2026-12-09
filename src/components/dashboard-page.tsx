"use client";

import { ArrowRight, BadgeIndianRupee, CalendarDays, Shuttlecock, Trophy, UsersRound } from "lucide-react";
import { SkillRating, Stat, type Section } from "@/components/ui-primitives";
import { formatPaise, type BadmintonSession } from "@/lib/finance";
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
  onNavigate,
  bettingPayments,
  matches,
  players,
  sessions,
}: {
  activePlayerCount: number;
  canManage: boolean;
  onCreateSession: () => void;
  onNavigate: (section: Section) => void;
  bettingPayments: BettingPayment[];
  matches: MatchRecord[];
  players: Player[];
  sessions: BadmintonSession[];
}) {
  const activePlayers = players.filter((player) => player.isActive);
  const leaders = getLeaderboards(activePlayers.map((player) => player.id), matches, sessions, bettingPayments);
  const totalOutstandingPaise =
    getCourtOutstandingPaise(sessions)
    + getBettingOutstandingPaise(getBettingBalances(matches, bettingPayments));

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">COURTSIDE LEDGER / 01</p>
          <h1>Dashboard</h1>
          <p>Your group at a glance.</p>
        </div>
        <button className="button button-secondary" onClick={() => onNavigate("players")} type="button">
          <UsersRound size={15} />Manage players
        </button>
      </div>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">BADMINTON, TOGETHER</p>
          <h1>More court time.<br />Less scorekeeping.</h1>
          <p>Keep your roster close and the numbers clear, so everyone can get back to the next game.</p>
          {canManage ? (
            <button className="button button-primary" onClick={onCreateSession} type="button">
              <CalendarDays size={16} />Create a session
            </button>
          ) : (
            <button className="button button-primary" onClick={() => onNavigate("sessions")} type="button">
              <CalendarDays size={16} />View sessions
            </button>
          )}
        </div>
        <div className="hero-mark" aria-hidden="true"><Shuttlecock /></div>
      </section>

      <section aria-label="Group overview" className="stats-strip">
        <Stat label="Active players" value={activePlayerCount} detail={`${players.length} on roster`} />
        <Stat label="Sessions held" value={sessions.length} detail={sessions.length ? "In your group" : "No sessions yet"} />
        <Stat label="Matches played" value={matches.length} detail={matches.length ? "Completed results" : "No results yet"} />
        <Stat label="Outstanding" value={formatPaise(totalOutstandingPaise)} detail="Court + match payments" />
      </section>

      <div className="dashboard-lower">
        <section>
          <div className="section-title-row">
            <div><h2>Player roster</h2><p>{activePlayerCount} active in the group</p></div>
            <button className="button button-quiet" onClick={() => onNavigate("players")} type="button">
              View all <ArrowRight size={14} />
            </button>
          </div>
          {activePlayers.length === 0 ? (
            <div className="empty-state">
              <UsersRound size={18} />
              <strong>Your roster starts here</strong>
              <p>Start a court booking. You can add the other players after entering the booker’s name.</p>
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

        <section>
          <div className="section-title-row">
            <div><h2>Quick actions</h2><p>Keep the group moving</p></div>
          </div>
          <div className="quick-actions">
            {canManage && (
              <button className="quick-action" onClick={onCreateSession} type="button">
                <span className="quick-icon"><CalendarDays size={17} /></span>
                <span className="quick-title">Create a session<span className="quick-description">Set the court and attendee list</span></span>
                <ArrowRight size={15} color="#89958d" />
              </button>
            )}
            <button className="quick-action" onClick={() => onNavigate("matches")} type="button">
              <span className="quick-icon"><Trophy size={17} /></span>
              <span className="quick-title">Match history<span className="quick-description">See results from the group</span></span>
              <ArrowRight size={15} color="#89958d" />
            </button>
            <button className="quick-action" onClick={() => onNavigate("settlement")} type="button">
              <span className="quick-icon"><BadgeIndianRupee size={17} /></span>
              <span className="quick-title">Group balances<span className="quick-description">Court costs and match payments</span></span>
              <ArrowRight size={15} color="#89958d" />
            </button>
          </div>
        </section>
      </div>

      <section className="dashboard-leaderboard">
        <div className="section-title-row"><div><h2>Player leaders</h2><p>Results, not ratings. Skill levels stay manual.</p></div></div>
        {matches.length === 0 ? (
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
