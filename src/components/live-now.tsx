"use client";

import { ChevronRight, Trophy } from "lucide-react";
import { motion } from "motion/react";
import { formatPairNames, type MatchRecord } from "@/lib/matches";

/**
 * Running matches. The top of each card opens the match; the two buttons underneath record the winner in one tap
 * (the score is optional and can be added afterwards).
 */
export default function LiveNow({
  matches,
  playerName,
  canManage,
  onOpen,
  onQuickWinner,
  busyMatchIds,
  contextLabel,
}: {
  matches: MatchRecord[];
  playerName: (id: string) => string;
  canManage: boolean;
  onOpen: (match: MatchRecord) => void;
  onQuickWinner?: (match: MatchRecord, side: "A" | "B") => void;
  busyMatchIds?: ReadonlySet<string>;
  /** Optional extra line per match, such as the session it belongs to. */
  contextLabel?: (match: MatchRecord) => string | null;
}) {
  if (matches.length === 0) return null;
  return (
    <section aria-label="Live now" className="live-now">
      <div className="live-now-head">
        <span aria-hidden="true" className="live-pulse-dot" />
        <strong>Live now</strong>
      </div>
      {matches.map((match) => {
        const context = contextLabel?.(match);
        const teamA = formatPairNames(match.teamAPlayerIds, playerName);
        const teamB = formatPairNames(match.teamBPlayerIds, playerName);
        const busy = busyMatchIds?.has(match.id) ?? false;
        return (
          <motion.div
            animate={{ opacity: 1, y: 0 }}
            className="live-now-card"
            initial={{ opacity: 0, y: -6 }}
            key={match.id}
          >
            <button className="live-now-open" onClick={() => onOpen(match)} type="button">
              <span className="live-now-meta">Match #{match.matchNumber}{context ? ` · ${context}` : ""}</span>
              <span className="live-now-teams">
                <span className="side-a">{teamA}</span>
                <em>vs</em>
                <span className="side-b">{teamB}</span>
              </span>
              <span className="live-now-cta">
                {canManage ? "Scores" : "View"}<ChevronRight size={14} />
              </span>
            </button>
            {canManage && onQuickWinner && (
              <div className="live-now-win" role="group" aria-label={`Who won Match #${match.matchNumber}?`}>
                {([["A", teamA], ["B", teamB]] as const).map(([side, names]) => (
                  <button
                    className={`live-now-win-btn side-${side.toLowerCase()}`}
                    disabled={busy}
                    key={side}
                    onClick={() => onQuickWinner(match, side)}
                    type="button"
                  >
                    <Trophy aria-hidden="true" size={14} />
                    <span>{names} won</span>
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        );
      })}
    </section>
  );
}
