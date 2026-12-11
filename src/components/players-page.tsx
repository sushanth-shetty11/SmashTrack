"use client";

import { ArrowRight, Pencil, Search, ShieldAlert, Trash2, UsersRound, X } from "lucide-react";
import { useState } from "react";
import { SkillRating } from "@/components/ui-primitives";
import { formatPaise, type BadmintonSession } from "@/lib/finance";
import type { MatchRecord } from "@/lib/matches";
import { getPlayerInitials, skillDescriptions, skillNames, type Player } from "@/lib/players";
import type { BettingPayment } from "@/lib/settlement";
import { calculatePlayerStatistics } from "@/lib/statistics";

const monthYearFormatter = new Intl.DateTimeFormat("en", { month: "short", year: "numeric" });
const shortDateFormatter = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

export default function PlayersPage({
  activePlayerCount,
  canManage,
  filteredPlayers,
  matches,
  mode,
  players,
  bettingPayments,
  sessions,
  onAddPlayer,
  onEditPlayer,
  onRequestDeletePlayer,
  onGoToSessions,
  storageError,
  search,
  setSearch,
}: {
  activePlayerCount: number;
  canManage: boolean;
  filteredPlayers: Player[];
  matches: MatchRecord[];
  mode: "local" | "supabase";
  players: Player[];
  bettingPayments: BettingPayment[];
  sessions: BadmintonSession[];
  onAddPlayer: () => void;
  onEditPlayer: (player: Player) => void;
  onRequestDeletePlayer: (player: Player) => void;
  onGoToSessions: () => void;
  storageError: string;
  search: string;
  setSearch: (value: string) => void;
}) {
  const [detailPlayerId, setDetailPlayerId] = useState<string | null>(null);
  const detailPlayer = players.find((player) => player.id === detailPlayerId) ?? null;
  const detailStats = detailPlayer
    ? calculatePlayerStatistics(detailPlayer.id, matches, sessions, bettingPayments)
    : null;
  const detailMatches = detailPlayer
    ? matches
      .filter((match) =>
        match.status === "completed"
        && [...match.teamAPlayerIds, ...match.teamBPlayerIds].includes(detailPlayer.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5)
    : [];

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">GROUP ROSTER</p>
          <h1>PLAYERS</h1>
          <p>{activePlayerCount} active player{activePlayerCount === 1 ? "" : "s"} in the roster.</p>
        </div>
        {canManage && (
          <button className="button button-primary" onClick={onAddPlayer} type="button">
            <UsersRound size={15} />Add player
          </button>
        )}
      </div>

      {(mode === "local" || storageError) && (
        <div className="local-notice" role="status">
          <ShieldAlert size={16} />
          {storageError
            ? <span><strong>Could not save this change.</strong> {storageError}</span>
            : <span><strong>Local development mode.</strong> Roster changes are stored only in this browser.</span>}
        </div>
      )}

      <div className="player-toolbar">
        <label className="search-wrap">
          <Search size={16} />
          <input aria-label="Search players" onChange={(event) => setSearch(event.target.value)} placeholder="Search players" value={search} />
        </label>
      </div>

      <div className="player-table">
        <div className="player-table-head"><span>Player</span><span>Skill rating</span><span>Status</span><span /></div>
        {filteredPlayers.length === 0 ? (
          <div className="empty-table">
            {search ? <Search size={22} /> : <UsersRound size={22} />}
            <strong>{search ? "No players match that search" : "No players added yet"}</strong>
            <p>{search ? "Try a different name." : "Add players here or while creating a session."}</p>
            {!search && (
              <button className="button button-primary" onClick={canManage ? onAddPlayer : onGoToSessions} type="button">
                {canManage ? "Add first player" : "Open sessions"}
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        ) : filteredPlayers.map((player) => (
          <div className={`player-row${player.isActive ? "" : " inactive-row"}`} key={player.id}>
            <div className="player-cell-name">
              <span className="player-avatar">{getPlayerInitials(player.name)}</span>
              <span className="player-name-copy">
                <button className="player-open-button" onClick={() => setDetailPlayerId(player.id)} type="button">{player.name}</button>
                <span>Added {monthYearFormatter.format(new Date(player.createdAt))}</span>
              </span>
            </div>
            <div className="player-rating-cell">
              <SkillRating rating={player.skillRating} />
              <span className="skill-label">{skillNames[player.skillRating]}</span>
            </div>
            <div className="player-status-cell">
              <span className={`status-label${player.isActive ? "" : " inactive"}`}>{player.isActive ? "Active" : "Inactive"}</span>
            </div>
            <div className="player-actions">
              {canManage && (
                <>
                  <button aria-label={`Edit ${player.name}`} className="icon-button" onClick={() => onEditPlayer(player)} title="Edit player" type="button"><Pencil size={15} /></button>
                  <button aria-label={`Delete ${player.name}`} className="icon-button delete-player-button" onClick={() => onRequestDeletePlayer(player)} title="Delete player" type="button"><Trash2 size={15} /></button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="skill-guide" aria-label="Skill rating guide">
        {[1, 2, 3, 4, 5].map((rating) => (
          <div className="skill-guide-item" key={rating}>
            <strong>{rating} · {skillNames[rating]}</strong>
            <span>{skillDescriptions[rating]}</span>
          </div>
        ))}
      </div>

      {detailPlayer && detailStats && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailPlayerId(null); }}>
          <section aria-labelledby="player-detail-title" aria-modal="true" className="modal player-detail-modal" role="dialog">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">PLAYER PROFILE</p>
                <h2 id="player-detail-title">{detailPlayer.name}</h2>
                <p>Manual skill rating {detailPlayer.skillRating} · {skillNames[detailPlayer.skillRating]}</p>
              </div>
              <button aria-label="Close player details" className="icon-button" onClick={() => setDetailPlayerId(null)} type="button"><X size={17} /></button>
            </div>
            <div className="player-detail-stats">
              <div><span>Matches</span><strong>{detailStats.matchesPlayed}</strong></div>
              <div><span>Wins</span><strong>{detailStats.wins}</strong></div>
              <div><span>Losses</span><strong>{detailStats.losses}</strong></div>
              <div><span>Win rate</span><strong>{detailStats.winPercentage.toFixed(0)}%</strong></div>
            </div>
            <div className="player-detail-balances">
              <div>
                <span>Match balance</span>
                <strong className={detailStats.netBettingPaise >= 0 ? "receivable" : "payable"}>{formatPaise(Math.abs(detailStats.netBettingPaise))}</strong>
                <small>{detailStats.netBettingPaise > 0 ? "To receive" : detailStats.netBettingPaise < 0 ? "To pay" : "Settled"}</small>
              </div>
              <div>
                <span>Court balance</span>
                <strong className={detailStats.courtBalancePaise >= 0 ? "receivable" : "payable"}>{formatPaise(Math.abs(detailStats.courtBalancePaise))}</strong>
                <small>{detailStats.courtBalancePaise > 0 ? "To receive" : detailStats.courtBalancePaise < 0 ? "To pay" : "Settled"}</small>
              </div>
            </div>
            <div className="player-detail-history">
              <div className="section-title-row"><div><h2>RECENT MATCHES</h2><p>Latest five completed results.</p></div></div>
              {detailMatches.length === 0 ? (
                <p className="player-history-empty">No completed matches recorded yet.</p>
              ) : detailMatches.map((match) => {
                const isTeamA = match.teamAPlayerIds.includes(detailPlayer.id);
                const isWinner = (match.winningTeam === "A" && isTeamA) || (match.winningTeam === "B" && !isTeamA);
                const ownTeam = isTeamA ? match.teamAPlayerIds : match.teamBPlayerIds;
                const partnerNames = ownTeam
                  .filter((id) => id !== detailPlayer.id)
                  .map((id) => players.find((player) => player.id === id)?.name ?? "Removed player")
                  .join(" + ");
                return (
                  <div className="player-history-row" key={match.id}>
                    <span className={`player-result-mark${isWinner ? " win" : " loss"}`}>{isWinner ? "W" : "L"}</span>
                    <span>
                      <strong>Match {match.matchNumber}</strong>
                      <small>Partner: {partnerNames || "—"}</small>
                    </span>
                    <time>{shortDateFormatter.format(new Date(match.createdAt))}</time>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
