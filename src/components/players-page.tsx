"use client";

import EmptyState from "@/components/empty-state";
import { ArrowLeft, ArrowRight, Pencil, Search, ShieldAlert, Trash2, UsersRound } from "lucide-react";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import PlayerStatsReport from "@/components/player-stats-report";
import { SkeletonList } from "@/components/skeleton";
import { durations, easeOut, springs, staggerDelay } from "@/lib/motion";
import { formatPaise, type BadmintonSession } from "@/lib/finance";
import type { MatchRecord } from "@/lib/matches";
import { getPlayerInitials, type Player } from "@/lib/players";
import type { BettingPayment } from "@/lib/settlement";
import { calculatePlayerStatistics } from "@/lib/statistics";

type PlayerSortMode = "efficiency" | "wins" | "matches";

/** Players directory & rankings + full-screen scrollable Player Log route (`/players/<playerId>`). */
export default function PlayersPage({
  activePlayerCount,
  canManage,
  filteredPlayers,
  matches,
  players,
  selectedPlayerId,
  bettingPayments,
  sessions,
  onAddPlayer,
  onEditPlayer,
  onRequestDeletePlayer,
  onSelectPlayer,
  onGoToSessions,
  storageError,
  isLoading = false,
  search,
  setSearch,
}: {
  activePlayerCount: number;
  canManage: boolean;
  filteredPlayers: Player[];
  matches: MatchRecord[];
  players: Player[];
  selectedPlayerId: string | null;
  bettingPayments: BettingPayment[];
  sessions: BadmintonSession[];
  onAddPlayer: () => void;
  onEditPlayer: (player: Player) => void;
  onRequestDeletePlayer: (player: Player) => void;
  onSelectPlayer: (playerId: string | null) => void;
  onGoToSessions: () => void;
  storageError: string;
  /** True while the workspace is being (re)loaded; shows placeholders instead of the empty state. */
  isLoading?: boolean;
  search: string;
  setSearch: (value: string) => void;
}) {
  const [sortBy, setSortBy] = useState<PlayerSortMode>("efficiency");

  const playerMap = useMemo(
    () => new Map(players.map((player) => [player.id, player])),
    [players],
  );

  function playerName(id: string) {
    return playerMap.get(id)?.name ?? "Removed player";
  }

  const statsByPlayerId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculatePlayerStatistics>>();
    for (const player of players) {
      map.set(player.id, calculatePlayerStatistics(player.id, matches, sessions, bettingPayments));
    }
    return map;
  }, [bettingPayments, matches, players, sessions]);

  const rankedPlayers = useMemo(() => {
    return [...filteredPlayers].sort((a, b) => {
      if (a.isActive !== b.isActive) return Number(b.isActive) - Number(a.isActive);
      const sa = statsByPlayerId.get(a.id);
      const sb = statsByPlayerId.get(b.id);
      if (!sa || !sb) return a.name.localeCompare(b.name);
      if (sortBy === "wins") {
        return sb.wins - sa.wins || sb.winPercentage - sa.winPercentage || a.name.localeCompare(b.name);
      }
      if (sortBy === "matches") {
        return sb.matchesPlayed - sa.matchesPlayed || sb.wins - sa.wins || a.name.localeCompare(b.name);
      }
      const aHas = sa.matchesPlayed > 0 ? 1 : 0;
      const bHas = sb.matchesPlayed > 0 ? 1 : 0;
      return bHas - aHas
        || sb.winPercentage - sa.winPercentage
        || sb.wins - sa.wins
        || a.name.localeCompare(b.name);
    });
  }, [filteredPlayers, sortBy, statsByPlayerId]);

  // Full-screen scrollable Player Log route (`/players/<playerId>`)
  if (selectedPlayerId) {
    const detailPlayer = playerMap.get(selectedPlayerId) ?? null;
    const detailStats = detailPlayer ? statsByPlayerId.get(detailPlayer.id) ?? null : null;

    return (
      <div className="player-log-screen">
        <div className="screen-back-bar">
          <button className="flat-back-btn" onClick={() => onSelectPlayer(null)} type="button">
            <ArrowLeft size={16} />Back
          </button>
          {detailPlayer && canManage && (
            <button className="flat-text-action" onClick={() => onEditPlayer(detailPlayer)} type="button">
              <Pencil size={13} />Edit
            </button>
          )}
        </div>

        {detailPlayer && detailStats ? (
          <section className="workflow-panel compact-panel">
            <div className="compact-panel-head">
              <div>
                <h1>{detailPlayer.name}</h1>
                <p className="compact-sub">All-session player log</p>
              </div>
            </div>

            <PlayerStatsReport
              courtBalancePaise={detailStats.courtBalancePaise}
              matches={matches}
              netLabel="Bet net"
              netPaise={detailStats.netBettingPaise}
              playerId={detailPlayer.id}
              playerName={playerName}
              showMatchDate
              stats={detailStats}
            />
          </section>
        ) : (
          <section className="workflow-panel compact-panel">
            <h2>Player not found</h2>
            <p className="compact-sub">This player is no longer in the group roster.</p>
          </section>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Players</h1>
          <p>{activePlayerCount} active · Tap any player for full log &amp; rivals.</p>
        </div>
        {canManage && (
          <button className="button button-primary" onClick={onAddPlayer} type="button">
            <UsersRound size={15} />Add player
          </button>
        )}
      </div>

      {storageError && (
        <div className="local-notice" role="status">
          <ShieldAlert size={16} />
          <span><strong>Could not save this change.</strong> {storageError}</span>
        </div>
      )}

      <div className="player-toolbar players-rank-toolbar">
        <label className="search-wrap">
          <Search size={16} />
          <input aria-label="Search players" onChange={(event) => setSearch(event.target.value)} placeholder="Search players" value={search} />
        </label>
        <div className="format-segmented compact" role="group" aria-label="Rank players by">
          <button
            aria-pressed={sortBy === "efficiency"}
            className={`format-pill${sortBy === "efficiency" ? " active" : ""}`}
            onClick={() => setSortBy("efficiency")}
            type="button"
          >
            Efficiency
          </button>
          <button
            aria-pressed={sortBy === "wins"}
            className={`format-pill${sortBy === "wins" ? " active" : ""}`}
            onClick={() => setSortBy("wins")}
            type="button"
          >
            Wins
          </button>
          <button
            aria-pressed={sortBy === "matches"}
            className={`format-pill${sortBy === "matches" ? " active" : ""}`}
            onClick={() => setSortBy("matches")}
            type="button"
          >
            Matches
          </button>
        </div>
      </div>

      <div className="player-table compact-players-table">
        {rankedPlayers.length === 0 && isLoading ? (
          <SkeletonList count={5} />
        ) : rankedPlayers.length === 0 ? (
          <EmptyState
            description={search ? "Try a different name." : "Add the people you play with. You can also add them while booking a session."}
            icon={search ? Search : UsersRound}
            title={search ? "No players match that search" : "No players yet"}
          >
            {!search && (
              <button className="button button-primary" onClick={canManage ? onAddPlayer : onGoToSessions} type="button">
                {canManage ? "Add first player" : "Open sessions"}
                <ArrowRight size={14} />
              </button>
            )}
          </EmptyState>
        ) : rankedPlayers.map((player, index) => {
          const st = statsByPlayerId.get(player.id);
          const played = st?.matchesPlayed ?? 0;
          const wins = st?.wins ?? 0;
          const losses = st?.losses ?? 0;
          const winPct = st && played > 0 ? `${st.winPercentage.toFixed(0)}%` : "—";
          const net = st?.netBettingPaise ?? 0;
          const netTone = net > 0 ? "is-getting" : net < 0 ? "is-giving" : "is-even";
          const metric = sortBy === "wins"
            ? { value: String(wins), label: wins === 1 ? "win" : "wins" }
            : sortBy === "matches"
              ? { value: String(played), label: played === 1 ? "match" : "matches" }
              : { value: winPct, label: "efficiency" };
          const netStr = net > 0 ? `+${formatPaise(net)}` : net < 0 ? `-${formatPaise(Math.abs(net))}` : "₹0";

          return (
            <motion.div
              animate={{ opacity: 1, y: 0 }}
              className={`player-rank-row${player.isActive ? "" : " inactive-row"}`}
              initial={{ opacity: 0, y: 8 }}
              key={player.id}
              // Rows glide to their new rank when the sort changes.
              layout="position"
              transition={{
                layout: springs.ui,
                opacity: { duration: durations.base, ease: easeOut, delay: staggerDelay(index) },
                y: { duration: durations.base, ease: easeOut, delay: staggerDelay(index) },
              }}
            >
              <button className="player-rank-open" onClick={() => onSelectPlayer(player.id)} type="button">
                <span className="player-rank-num">#{index + 1}</span>
                <span className="player-avatar">{getPlayerInitials(player.name)}</span>
                <span className="player-rank-copy">
                  <strong>{player.name}{!player.isActive ? " · Inactive" : ""}</strong>
                  <small>{played} played · {wins}W–{losses}L</small>
                </span>
                <span className="player-rank-metric" key={sortBy}>
                  <b>{metric.value}</b>
                  <em className={netTone}>{netStr}</em>
                </span>
              </button>
              {canManage && (
                <div className="player-actions">
                  <button aria-label={`Edit ${player.name}`} className="icon-button" onClick={() => onEditPlayer(player)} title="Edit player" type="button"><Pencil size={14} /></button>
                  <button aria-label={`Delete ${player.name}`} className="icon-button delete-player-button" onClick={() => onRequestDeletePlayer(player)} title="Delete player" type="button"><Trash2 size={14} /></button>
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
    </>
  );
}
