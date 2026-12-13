"use client";

import { BadgeIndianRupee, Check, ChevronDown, ChevronLeft, ChevronRight, Crown, Flame, Handshake, Swords, Target, Trophy, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import EmptyState from "@/components/empty-state";
import { BanterBadge } from "@/components/banter-card";
import FormDots from "@/components/form-dots";
import {
  getBanterEnabled,
  pickLeaderboardBanter,
  pickRaceBanter,
  pickStreakCallBanter,
  subscribeBanter,
} from "@/lib/memes";
import Modal from "@/components/modal";
import VersusBar from "@/components/versus-bar";
import {
  buildLeaderboard,
  filterMatchesForScope,
  MIN_MATCHES_FOR_RANK,
  rankMovement,
  type LeaderboardScope,
} from "@/lib/leaderboard";
import { formatPaise, formatSessionDate, type BadmintonSession } from "@/lib/finance";
import type { MatchRecord } from "@/lib/matches";
import { getPlayerInitials, type Player } from "@/lib/players";
import { springs } from "@/lib/motion";


function Highlight({ icon, label, value, detail }: { icon: ReactNode; label: string; value: string; detail: string }) {
  return (
    <div className="lb-highlight">
      <span className="lb-highlight-icon">{icon}</span>
      <small>{label}</small>
      <strong>{value}</strong>
      <em>{detail}</em>
    </div>
  );
}

export default function LeaderboardPage({
  players,
  matches,
  sessions,
  onSelectPlayer,
  onGoToSessions,
}: {
  players: Player[];
  matches: MatchRecord[];
  sessions: BadmintonSession[];
  onSelectPlayer: (playerId: string) => void;
  onGoToSessions: () => void;
}) {
  const [scope, setScope] = useState<LeaderboardScope>("all");
  const isSession = scope.startsWith("session:");
  const [pickerOpen, setPickerOpen] = useState(false);
  const banterOn = useSyncExternalStore(subscribeBanter, getBanterEnabled, () => true);

  const nameOf = useMemo(() => {
    const map = new Map(players.map((player) => [player.id, player.name]));
    return (id: string) => map.get(id) ?? "Removed player";
  }, [players]);

  const { board, movement } = useMemo(() => {
    const inPeriod = filterMatchesForScope(matches, scope);
    // Anyone who played in the period counts, even if they are inactive now.
    const ids = new Set(players.filter((player) => player.isActive).map((player) => player.id));
    for (const match of inPeriod) {
      for (const id of [...match.teamAPlayerIds, ...match.teamBPlayerIds]) ids.add(id);
    }
    const inSession = scope.startsWith("session:");
    const minMatches = inSession ? 1 : MIN_MATCHES_FOR_RANK;
    return {
      board: buildLeaderboard([...ids], inPeriod, minMatches),
      // "Since last session" only makes sense for the running tables, not for a single session.
      movement: inSession ? new Map<string, number>() : rankMovement([...ids], inPeriod, minMatches),
    };
  }, [matches, scope, players]);

  const sessionOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const match of matches) {
      if (match.status === "completed") counts.set(match.sessionId, (counts.get(match.sessionId) ?? 0) + 1);
    }
    return sessions
      .filter((session) => counts.has(session.id))
      .sort((a, b) => `${b.sessionDate}T${b.startTime}`.localeCompare(`${a.sessionDate}T${a.startTime}`))
      .map((session) => ({
        id: session.id,
        title: session.name || formatSessionDate(session.sessionDate),
        meta: [
          formatSessionDate(session.sessionDate),
          players.find((player) => player.id === session.bookedByPlayerId)?.name,
          `${counts.get(session.id)} ${counts.get(session.id) === 1 ? "match" : "matches"}`,
        ].filter(Boolean).join(" · "),
      }));
  }, [matches, sessions, players]);

  const selectedSessionId = isSession ? scope.slice("session:".length) : null;
  const selectedIndex = sessionOptions.findIndex((option) => option.id === selectedSessionId);
  const selectedOption = selectedIndex >= 0 ? sessionOptions[selectedIndex] : null;

  function chooseSession(id: string) {
    setScope(`session:${id}`);
    setPickerOpen(false);
  }

  function stepSession(delta: number) {
    const next = sessionOptions[selectedIndex + delta];
    if (next) setScope(`session:${next.id}`);
  }

  const ranked = board.rows.filter((row) => row.played > 0);
  const maxPlayed = Math.max(0, ...ranked.map((row) => row.played));
  const crownId = ranked[0]?.qualified ? ranked[0].playerId : null;

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Ranks</h1>
          <p>{board.matchCount} finished {board.matchCount === 1 ? "match" : "matches"}{isSession ? " in this session" : ""} · ranked by win rate</p>
        </div>
      </div>

      <div className="lb-scope">
        <div className="format-segmented compact" role="group" aria-label="Show rankings for">
          {([["all", "All time"], ["month", "This month"], ["session", "Session"]] as const).map(([id, label]) => {
            const active = id === "session" ? isSession : scope === id;
            const unavailable = id === "session" && sessionOptions.length === 0;
            return (
              <button
                aria-pressed={active}
                className={`format-pill${active ? " active" : ""}`}
                disabled={unavailable}
                key={id}
                onClick={() => {
                  if (id === "session") {
                    if (!isSession && sessionOptions[0]) setScope(`session:${sessionOptions[0].id}`);
                  } else {
                    setScope(id);
                  }
                }}
                type="button"
              >
                {label}
              </button>
            );
          })}
        </div>

        {isSession && selectedOption && (
          <div className="lb-session-bar">
            <button
              aria-label="Newer session"
              className="lb-step"
              disabled={selectedIndex <= 0}
              onClick={() => stepSession(-1)}
              type="button"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              aria-haspopup="dialog"
              className="lb-session-chip"
              onClick={() => setPickerOpen(true)}
              type="button"
            >
              <span>
                <strong>{selectedOption.title}</strong>
                <small>{selectedOption.meta}</small>
              </span>
              <ChevronDown size={15} />
            </button>
            <button
              aria-label="Older session"
              className="lb-step"
              disabled={selectedIndex >= sessionOptions.length - 1}
              onClick={() => stepSession(1)}
              type="button"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      <AnimatePresence>
        {pickerOpen && (
          <Modal className="lb-picker" labelledBy="lb-picker-title" onClose={() => setPickerOpen(false)}>
            <div className="modal-heading">
              <div>
                <h2 id="lb-picker-title">Choose a session</h2>
                <p>See rankings for just that day.</p>
              </div>
              <button aria-label="Close" className="icon-button" onClick={() => setPickerOpen(false)} type="button">
                <X size={17} />
              </button>
            </div>
            <ul className="lb-picker-list" role="listbox" aria-label="Sessions">
              {sessionOptions.map((option) => {
                const selected = option.id === selectedSessionId;
                return (
                  <li key={option.id} role="presentation">
                    <button
                      aria-selected={selected}
                      className={`lb-picker-option${selected ? " is-selected" : ""}`}
                      onClick={() => chooseSession(option.id)}
                      role="option"
                      type="button"
                    >
                      <span>
                        <strong>{option.title}</strong>
                        <small>{option.meta}</small>
                      </span>
                      {selected && <Check size={16} />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Modal>
        )}
      </AnimatePresence>

      {ranked.length === 0 ? (
        <EmptyState
          description="Rankings appear once matches are finished."
          icon={Trophy}
          title={scope === "month" ? "No finished matches this month" : isSession ? "No finished matches in this session" : "No finished matches yet"}
        >
          <button className="button button-primary" onClick={onGoToSessions} type="button">Open sessions</button>
        </EmptyState>
      ) : (
        <>
          {board.throne && (
            <section aria-label="The throne" className="lb-throne">
              <div className="lb-throne-head">
                <div className="lb-throne-main">
                  <p className="lb-throne-eyebrow"><Crown aria-hidden="true" size={14} />{isSession ? "Session winner" : "On the throne"}</p>
                  <button className="lb-throne-name" onClick={() => onSelectPlayer(board.throne!.leaderId)} type="button">
                    {nameOf(board.throne.leaderId)}
                  </button>
                  <p className="lb-throne-sub">
                    {Math.round(ranked[0].winRate)}% win rate · {ranked[0].wins}W–{ranked[0].losses}L
                  </p>
                </div>
                <BanterBadge
                  pick={pickLeaderboardBanter({
                    kind: board.streakCall?.kind === "loss" ? "loss-streak" : "throne",
                    name: board.streakCall?.kind === "loss"
                      ? nameOf(board.streakCall.playerId)
                      : nameOf(board.throne.leaderId),
                    streak: board.streakCall?.streak,
                  })}
                />
              </div>
              <p className={`lb-throne-race${banterOn ? " is-meme-copy" : ""}`}>
                {board.throne.challengerId === null
                  ? (banterOn ? "Yaaru ilva? Banni ninamman, aadi nodona!" : "No challenger yet — play more matches to join the race.")
                  : banterOn
                    ? pickRaceBanter(nameOf(board.throne.challengerId), board.throne.leadPoints, board.throne.winsToLevel)
                    : board.throne.leadPoints !== null && board.throne.leadPoints < 1
                      ? `Level with ${nameOf(board.throne.challengerId)}. The next win takes the lead.`
                      : `Leads ${nameOf(board.throne.challengerId)} by ${Math.round(board.throne.leadPoints ?? 0)} points${
                        board.throne.winsToLevel > 0
                          ? ` — ${nameOf(board.throne.challengerId)} needs ${board.throne.winsToLevel} more ${board.throne.winsToLevel === 1 ? "win" : "wins"} to level.`
                          : " — one result could flip it."
                      }`}
              </p>
              {board.streakCall && (
                <p className={`lb-throne-streak${banterOn ? " is-meme-copy" : ""}`}>
                  <Flame aria-hidden="true" size={14} />
                  {banterOn
                    ? pickStreakCallBanter(board.streakCall.kind, nameOf(board.streakCall.playerId), board.streakCall.streak)
                    : board.streakCall.kind === "win"
                      ? `${nameOf(board.streakCall.playerId)} has won ${board.streakCall.streak} in a row. Who stops them?`
                      : `${nameOf(board.streakCall.playerId)} has lost ${board.streakCall.streak} in a row. Time for a comeback.`}
                </p>
              )}
            </section>
          )}

          <section aria-label="Highlights" className="lb-highlights">
            {board.mostWins && (
              <Highlight
                detail={`${board.mostWins.wins} wins`}
                icon={<Trophy size={15} />}
                label="Most wins"
                value={nameOf(board.mostWins.playerId)}
              />
            )}
            {board.bestStreak && board.bestStreak.bestStreak >= 2 && (
              <Highlight
                detail={`${board.bestStreak.bestStreak} wins in a row`}
                icon={<Flame size={15} />}
                label="Best streak"
                value={nameOf(board.bestStreak.playerId)}
              />
            )}
            {board.biggestPointDiff && (
              <Highlight
                detail={`+${board.biggestPointDiff.pointDiff} points`}
                icon={<Target size={15} />}
                label="Point difference"
                value={nameOf(board.biggestPointDiff.playerId)}
              />
            )}
            {board.topEarner && board.topEarner.netPaise > 0 && (
              <Highlight
                detail={`+${formatPaise(board.topEarner.netPaise)} won`}
                icon={<BadgeIndianRupee size={15} />}
                label="Top earner"
                value={nameOf(board.topEarner.playerId)}
              />
            )}
            {board.bestPartnership && (
              <Highlight
                detail={`${board.bestPartnership.wins} of ${board.bestPartnership.played} won together`}
                icon={<Handshake size={15} />}
                label="Best partners"
                value={board.bestPartnership.playerIds.map(nameOf).join(" & ")}
              />
            )}
          </section>

          {board.rivalries.length > 0 && (
            <section aria-label="Rivalries" className="lb-rivalries">
              <div className="lb-rivalries-head">
                <h2 className="lb-section-title"><Swords aria-hidden="true" size={15} />Rivalries</h2>
                <BanterBadge
                  pick={pickLeaderboardBanter({
                    kind: "rivalry",
                    name: "Rivalries",
                  })}
                />
              </div>
              <ul>
                {board.rivalries.map((rivalry) => {
                  const [x, y] = rivalry.playerIds;
                  const gap = Math.abs(rivalry.winsA - rivalry.winsB);
                  const ahead = rivalry.winsA > rivalry.winsB ? x : y;
                  return (
                    <li key={`${x}:${y}`}>
                      <VersusBar nameA={nameOf(x)} nameB={nameOf(y)} winsA={rivalry.winsA} winsB={rivalry.winsB} />
                      <p className={`lb-rivalry-tag${gap <= 1 ? " is-close" : ""}${banterOn ? " is-meme-copy" : ""}`}>
                        {banterOn
                          ? gap === 0
                            ? "Level ninamman — next match-e climax!"
                            : gap === 1
                              ? `${nameOf(ahead)} 1 win munde — thika tight fight!`
                              : `${nameOf(ahead)} leads by ${gap} — thika muchkond tirugi hodi!`
                          : gap === 0
                            ? "Dead level — the next match decides it."
                            : gap === 1
                              ? `${nameOf(ahead)} is one win ahead. Anyone's game.`
                              : `${nameOf(ahead)} leads by ${gap}. Time to hit back?`}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <ol className="lb-list">
            {ranked.map((row, index) => {
              const above = row.qualified && index > 0 ? ranked[index - 1] : null;
              const winsBehind = above ? above.wins - row.wins : 0;
              const moved = movement.get(row.playerId) ?? 0;
              return (
              <motion.li
                animate={{ opacity: 1, y: 0 }}
                className={`lb-row${row.qualified ? "" : " is-unranked"}`}
                initial={{ opacity: 0, y: 8 }}
                key={row.playerId}
                layout="position"
                transition={{ ...springs.ui, delay: Math.min(index, 8) * 0.03 }}
              >
                <button className="lb-open" onClick={() => onSelectPlayer(row.playerId)} type="button">
                  <span className="lb-rank-cell">
                    <span className={`lb-rank${row.qualified && index < 3 ? ` is-top-${index + 1}` : ""}`}>
                      {row.qualified ? index + 1 : "–"}
                    </span>
                    {moved !== 0 && (
                      <span
                        aria-label={`${moved > 0 ? "Up" : "Down"} ${Math.abs(moved)} ${Math.abs(moved) === 1 ? "place" : "places"} since the last session`}
                        className={`lb-move ${moved > 0 ? "is-up" : "is-down"}`}
                      >
                        {moved > 0 ? "▲" : "▼"}{Math.abs(moved)}
                      </span>
                    )}
                  </span>
                  <span className="player-avatar">{getPlayerInitials(nameOf(row.playerId))}</span>
                  <span className="lb-copy">
                    <strong>
                      {nameOf(row.playerId)}
                      {row.playerId === crownId && <Crown aria-label="Leader" className="lb-crown" size={13} />}
                    </strong>
                    <small>
                      {row.played} played · {row.wins}W–{row.losses}L
                      {row.currentStreak >= 2 ? ` · ${row.currentStreak}W streak` : ""}
                    </small>
                    {above && (
                      <small className="lb-chase">
                        {winsBehind > 0
                          ? `${winsBehind} ${winsBehind === 1 ? "win" : "wins"} behind ${nameOf(above.playerId)}`
                          : `Chasing ${nameOf(above.playerId)}`}
                      </small>
                    )}
                    <span className="lb-bar" aria-hidden="true">
                      <span style={{ width: `${row.winRate}%` }} />
                    </span>
                  </span>
                  <span className="lb-side">
                    <b>{Math.round(row.winRate)}%</b>
                    <FormDots form={row.form} />
                  </span>
                </button>
              </motion.li>
              );
            })}
          </ol>

          {!isSession && ranked.some((row) => !row.qualified) && (
            <p className="lb-footnote">
              Players need {MIN_MATCHES_FOR_RANK} finished matches to be ranked
              {maxPlayed < MIN_MATCHES_FOR_RANK ? ` — the most so far is ${maxPlayed}.` : "."}
            </p>
          )}
        </>
      )}
    </>
  );
}
