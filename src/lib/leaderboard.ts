import type { MatchRecord } from "@/lib/matches";

export type LeaderboardPeriod = "all" | "month";

/** What the leaderboard covers: everything, this month, or one session. */
export type LeaderboardScope = LeaderboardPeriod | `session:${string}`;

export type LeaderboardRow = {
  playerId: string;
  played: number;
  wins: number;
  losses: number;
  winRate: number;
  /** Points scored minus points conceded, over matches that have game scores. */
  pointDiff: number;
  /** Consecutive wins (positive) or losses (negative) ending with the latest match. */
  currentStreak: number;
  bestStreak: number;
  form: Array<"W" | "L">;
  /** False until the player has played enough matches to be ranked by win rate. */
  qualified: boolean;
};

export type PartnerRecord = { playerIds: [string, string]; played: number; wins: number; winRate: number };

export type Leaderboard = {
  rows: LeaderboardRow[];
  mostWins: LeaderboardRow | null;
  bestStreak: LeaderboardRow | null;
  biggestPointDiff: LeaderboardRow | null;
  bestPartnership: PartnerRecord | null;
  matchCount: number;
};

export const MIN_MATCHES_FOR_RANK = 3;
const MIN_PARTNER_MATCHES = 2;

/** Completed matches inside the period, oldest first. */
export function filterMatchesForPeriod(
  matches: readonly MatchRecord[],
  period: LeaderboardPeriod,
  now: Date = new Date(),
): MatchRecord[] {
  const start = period === "month" ? new Date(now.getFullYear(), now.getMonth(), 1).getTime() : 0;
  return matches
    .filter((match) => match.status === "completed" && match.winningTeam !== null)
    .filter((match) => new Date(match.createdAt).getTime() >= start)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() || a.matchNumber - b.matchNumber);
}

/** Completed matches for the chosen scope, oldest first. */
export function filterMatchesForScope(
  matches: readonly MatchRecord[],
  scope: LeaderboardScope,
  now: Date = new Date(),
): MatchRecord[] {
  if (scope.startsWith("session:")) {
    const sessionId = scope.slice("session:".length);
    return filterMatchesForPeriod(matches, "all", now).filter((match) => match.sessionId === sessionId);
  }
  return filterMatchesForPeriod(matches, scope as LeaderboardPeriod, now);
}

export function buildLeaderboard(
  playerIds: readonly string[],
  matches: readonly MatchRecord[],
  minMatches: number = MIN_MATCHES_FOR_RANK,
): Leaderboard {
  const rows = new Map<string, LeaderboardRow & { run: number }>();
  for (const playerId of playerIds) {
    rows.set(playerId, {
      playerId, played: 0, wins: 0, losses: 0, winRate: 0, pointDiff: 0,
      currentStreak: 0, bestStreak: 0, form: [], qualified: false, run: 0,
    });
  }
  const partners = new Map<string, PartnerRecord>();

  for (const match of matches) {
    const sides = [
      { ids: match.teamAPlayerIds, won: match.winningTeam === "A", own: "teamAPoints" as const, other: "teamBPoints" as const },
      { ids: match.teamBPlayerIds, won: match.winningTeam === "B", own: "teamBPoints" as const, other: "teamAPoints" as const },
    ];
    for (const side of sides) {
      const diff = (match.gameScores ?? []).reduce((sum, game) => sum + game[side.own] - game[side.other], 0);
      for (const id of side.ids) {
        const row = rows.get(id);
        if (!row) continue;
        row.played += 1;
        row.pointDiff += diff;
        if (side.won) {
          row.wins += 1;
          row.run = row.run > 0 ? row.run + 1 : 1;
        } else {
          row.losses += 1;
          row.run = row.run < 0 ? row.run - 1 : -1;
        }
        row.bestStreak = Math.max(row.bestStreak, row.run);
        row.form.push(side.won ? "W" : "L");
      }
      if (side.ids.length === 2) {
        const key = [...side.ids].sort().join(":");
        const record = partners.get(key) ?? { playerIds: [side.ids[0], side.ids[1]] as [string, string], played: 0, wins: 0, winRate: 0 };
        record.played += 1;
        if (side.won) record.wins += 1;
        record.winRate = (record.wins / record.played) * 100;
        partners.set(key, record);
      }
    }
  }

  const list: LeaderboardRow[] = [...rows.values()].map(({ run, ...row }) => ({
    ...row,
    currentStreak: run,
    winRate: row.played === 0 ? 0 : (row.wins / row.played) * 100,
    form: row.form.slice(-5),
    qualified: row.played >= minMatches,
  }));

  list.sort((a, b) =>
    Number(b.qualified) - Number(a.qualified)
    || b.winRate - a.winRate
    || b.wins - a.wins
    || b.pointDiff - a.pointDiff
    || b.played - a.played);

  const pick = (rowsIn: LeaderboardRow[], score: (row: LeaderboardRow) => number): LeaderboardRow | null => {
    let best: LeaderboardRow | null = null;
    for (const row of rowsIn) {
      if (score(row) > 0 && (best === null || score(row) > score(best))) best = row;
    }
    return best;
  };

  const bestPartnership = [...partners.values()]
    .filter((record) => record.played >= MIN_PARTNER_MATCHES && record.wins > 0)
    .sort((a, b) => b.winRate - a.winRate || b.wins - a.wins)[0] ?? null;

  return {
    rows: list,
    mostWins: pick(list, (row) => row.wins),
    bestStreak: pick(list, (row) => row.bestStreak),
    biggestPointDiff: pick(list, (row) => row.pointDiff),
    bestPartnership,
    matchCount: matches.length,
  };
}
