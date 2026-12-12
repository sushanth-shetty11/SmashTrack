"use client";

import { motion } from "motion/react";
import { useMemo, useState } from "react";
import FormDots from "@/components/form-dots";
import VersusBar from "@/components/versus-bar";
import { easeOut } from "@/lib/motion";
import { formatPaise } from "@/lib/finance";
import {
  formatPairNames,
  getMatchFormat,
  getMatchStakePerPlayerPaise,
  type MatchRecord,
} from "@/lib/matches";
import { getHeadToHead, getRecentForm, type PlayerStatistics } from "@/lib/statistics";

const shortDateFormatter = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

/** Builds oriented game score strings from the perspective of a specific player's team (`myScore-oppScore`). */
function formatPlayerOrientedScores(match: MatchRecord, onTeamA: boolean): string | null {
  const scores = match.gameScores;
  if (!scores || scores.length === 0) return null;
  return scores
    .map((g) => (onTeamA ? `${g.teamAPoints}-${g.teamBPoints}` : `${g.teamBPoints}-${g.teamAPoints}`))
    .join(", ");
}

/** Shared visual player analytics & clean match log used inside both Session and Players screens. */
export default function PlayerStatsReport({
  playerId,
  stats,
  matches,
  playerName,
  netLabel,
  netPaise,
  showMatchDate = false,
  courtBalancePaise,
}: {
  playerId: string;
  stats: PlayerStatistics;
  matches: MatchRecord[];
  playerName: (id: string) => string;
  netLabel: string;
  netPaise: number;
  showMatchDate?: boolean;
  courtBalancePaise?: number;
}) {
  const { mostWonAgainst, mostLostAgainst } = useMemo(() => {
    const byWins = [...stats.playedAgainst]
      .filter((item) => item.wins > 0)
      .sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.matches - a.matches);
    const byLosses = [...stats.playedAgainst]
      .filter((item) => item.losses > 0)
      .sort((a, b) => b.losses - a.losses || a.wins - b.wins || b.matches - a.matches);
    return {
      mostWonAgainst: byWins[0] ?? null,
      mostLostAgainst: byLosses[0] ?? null,
    };
  }, [stats.playedAgainst]);

  const form = useMemo(() => getRecentForm(matches, playerId), [matches, playerId]);
  const [rivalId, setRivalId] = useState<string | null>(null);
  const headToHead = useMemo(
    () => (rivalId ? getHeadToHead(matches, playerId, rivalId) : null),
    [matches, playerId, rivalId],
  );

  const orderedMatches = useMemo(
    () => [...matches]
      .filter((match) =>
        match.status === "completed"
        && [...match.teamAPlayerIds, ...match.teamBPlayerIds].includes(playerId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.matchNumber - a.matchNumber),
    [matches, playerId],
  );

  const netTone = netPaise > 0 ? "is-getting" : netPaise < 0 ? "is-giving" : "is-even";
  const netDisplay = netPaise > 0
    ? `+${formatPaise(netPaise)}`
    : netPaise < 0
      ? `-${formatPaise(Math.abs(netPaise))}`
      : "₹0";

  return (
    <div className="player-report-stack">
      {/* 1. Compact Key Metrics */}
      <div className="report-kpi-grid">
        <div className="report-kpi-cell">
          <span>Played</span>
          <strong>{stats.matchesPlayed}</strong>
          <small>{stats.wins}W – {stats.losses}L</small>
          <FormDots form={form} />
        </div>
        <div className="report-kpi-cell">
          <span>Efficiency</span>
          <strong>{stats.matchesPlayed > 0 ? `${stats.winPercentage.toFixed(0)}%` : "—"}</strong>
          <small>Win rate</small>
        </div>
        <div className="report-kpi-cell">
          <span>{netLabel}</span>
          <strong className={`glance-amount ${netTone}`}>{netDisplay}</strong>
          <small>{netPaise > 0 ? "Getting" : netPaise < 0 ? "Spending" : "Even"}</small>
        </div>
        {courtBalancePaise !== undefined && (
          <div className="report-kpi-cell">
            <span>Court fee</span>
            <strong className={`glance-amount ${courtBalancePaise > 0 ? "is-getting" : courtBalancePaise < 0 ? "is-giving" : "is-even"}`}>
              {courtBalancePaise > 0 ? `+${formatPaise(courtBalancePaise)}` : courtBalancePaise < 0 ? `-${formatPaise(Math.abs(courtBalancePaise))}` : "₹0"}
            </strong>
            <small>{courtBalancePaise > 0 ? "To receive" : courtBalancePaise < 0 ? "To pay" : "Settled"}</small>
          </div>
        )}
      </div>

      {/* 2. Best / Toughest Rival Insights */}
      {(mostWonAgainst || mostLostAgainst) && (
        <div className="rival-callouts-grid">
          <div className="rival-callout is-best">
            <span>Beat most often</span>
            <strong>{mostWonAgainst ? playerName(mostWonAgainst.playerId) : "—"}</strong>
            <small>
              {mostWonAgainst ? `${mostWonAgainst.wins}W – ${mostWonAgainst.losses}L` : "No wins yet"}
            </small>
          </div>
          <div className="rival-callout is-tough">
            <span>Lost most against</span>
            <strong>{mostLostAgainst ? playerName(mostLostAgainst.playerId) : "—"}</strong>
            <small>
              {mostLostAgainst ? `${mostLostAgainst.wins}W – ${mostLostAgainst.losses}L` : "No losses yet"}
            </small>
          </div>
        </div>
      )}

      {stats.matchesPlayed === 0 ? (
        <p className="field-hint">No completed matches recorded yet.</p>
      ) : (
        <>
          {/* 3. Visual Record vs Opponents */}
          {stats.playedAgainst.length > 0 && (
            <div className="report-section-card">
              <div className="waiting-pool-head">
                <strong>Against opponents</strong>
                <span>Most played first</span>
              </div>
              <div className="combo-bars-list">
                {stats.playedAgainst.map((combo) => {
                  const winPct = combo.matches > 0 ? Math.round((combo.wins / combo.matches) * 100) : 0;
                  return (
                    <button
                      aria-expanded={rivalId === combo.playerId}
                      className="combo-bar-row combo-bar-button"
                      key={`vs-${combo.playerId}`}
                      onClick={() => setRivalId((current) => (current === combo.playerId ? null : combo.playerId))}
                      type="button"
                    >
                      <span className="combo-bar-who">
                        <strong>{playerName(combo.playerId)}</strong>
                        <small>{combo.matches} {combo.matches === 1 ? "match" : "matches"}</small>
                      </span>
                      <span className="combo-split-track" aria-hidden="true">
                        {combo.wins > 0 && (
                          <motion.span className="combo-fill-win" initial={{ width: 0 }} transition={{ duration: 0.5, ease: easeOut }} viewport={{ once: true }} whileInView={{ width: `${winPct}%` }} />
                        )}
                        {combo.losses > 0 && (
                          <motion.span className="combo-fill-loss" initial={{ width: 0 }} transition={{ duration: 0.5, ease: easeOut }} viewport={{ once: true }} whileInView={{ width: `${100 - winPct}%` }} />
                        )}
                      </span>
                      <span className="combo-wl-badge">
                        <em className="combo-win">{combo.wins}W</em>
                        {" · "}
                        <em className="combo-loss">{combo.losses}L</em>
                      </span>
                    </button>
                  );
                })}
              </div>
              {headToHead && rivalId && (
                <div className="h2h-panel">
                  <VersusBar
                    nameA={playerName(playerId)}
                    nameB={playerName(rivalId)}
                    winsA={headToHead.winsA}
                    winsB={headToHead.winsB}
                  />
                  <p className="field-hint">
                    {headToHead.matches} {headToHead.matches === 1 ? "meeting" : "meetings"}
                    {headToHead.pointDiffA !== 0 ? ` · points ${headToHead.pointDiffA > 0 ? "+" : ""}${headToHead.pointDiffA}` : ""}
                    {headToHead.netBettingAPaise !== 0
                      ? ` · bets ${headToHead.netBettingAPaise > 0 ? "+" : "-"}${formatPaise(Math.abs(headToHead.netBettingAPaise))}`
                      : ""}
                  </p>
                  <FormDots form={headToHead.lastFiveA} label="Last meetings" />
                </div>
              )}
            </div>
          )}

          {/* 4. Visual Record with Partners (Doubles) */}
          {stats.playedWith.length > 0 && (
            <div className="report-section-card">
              <div className="waiting-pool-head">
                <strong>With partners</strong>
                <span>Win rate together</span>
              </div>
              <div className="combo-bars-list">
                {stats.playedWith.map((combo) => {
                  const winPct = combo.matches > 0 ? Math.round((combo.wins / combo.matches) * 100) : 0;
                  return (
                    <div className="combo-bar-row" key={`with-${combo.playerId}`}>
                      <div className="combo-bar-who">
                        <strong>{playerName(combo.playerId)}</strong>
                        <small>{combo.matches} {combo.matches === 1 ? "match" : "matches"}</small>
                      </div>
                      <div className="combo-split-track" aria-hidden="true">
                        {combo.wins > 0 && (
                          <motion.span className="combo-fill-win" initial={{ width: 0 }} transition={{ duration: 0.5, ease: easeOut }} viewport={{ once: true }} whileInView={{ width: `${winPct}%` }} />
                        )}
                        {combo.losses > 0 && (
                          <motion.span className="combo-fill-loss" initial={{ width: 0 }} transition={{ duration: 0.5, ease: easeOut }} viewport={{ once: true }} whileInView={{ width: `${100 - winPct}%` }} />
                        )}
                      </div>
                      <span className="combo-wl-badge">
                        <em className="combo-win">{combo.wins}W</em>
                        {" · "}
                        <em className="combo-loss">{combo.losses}L</em>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. Clean Scannable Match Log */}
          <div className="report-section-card">
            <div className="waiting-pool-head">
              <strong>Match log ({orderedMatches.length})</strong>
              <span>Latest first</span>
            </div>
            <div className="clean-match-log">
              {orderedMatches.map((match) => {
                const onTeamA = match.teamAPlayerIds.includes(playerId);
                const won = (onTeamA && match.winningTeam === "A") || (!onTeamA && match.winningTeam === "B");
                const partners = (onTeamA ? match.teamAPlayerIds : match.teamBPlayerIds).filter((id) => id !== playerId);
                const opponents = onTeamA ? match.teamBPlayerIds : match.teamAPlayerIds;
                const stake = getMatchStakePerPlayerPaise(match);
                const orientedScores = formatPlayerOrientedScores(match, onTeamA);

                return (
                  <div className="clean-log-row" key={match.id}>
                    <span className={`player-result-mark compact${won ? " win" : " loss"}`}>
                      {won ? "W" : "L"}
                    </span>
                    <div className="clean-log-copy">
                      <strong>
                        vs {formatPairNames(opponents, playerName)}
                      </strong>
                      <small>
                        #{match.matchNumber} · {getMatchFormat(match)}
                        {partners.length > 0 ? ` · With ${formatPairNames(partners, playerName)}` : ""}
                        {orientedScores ? ` · ${orientedScores}` : ""}
                        {showMatchDate ? ` · ${shortDateFormatter.format(new Date(match.createdAt))}` : ""}
                      </small>
                    </div>
                    <span className={`clean-log-amount ${won ? "is-getting" : "is-giving"}`}>
                      {won ? `+${formatPaise(stake)}` : `-${formatPaise(stake)}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
