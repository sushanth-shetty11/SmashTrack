import { getMatchStakePerPlayerPaise, type MatchRecord } from "@/lib/matches";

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
  /** Money won minus money lost on stakes, in paise. */
  netPaise: number;
  /** False until the player has played enough matches to be ranked by win rate. */
  qualified: boolean;
};

export type PartnerRecord = { playerIds: [string, string]; played: number; wins: number; winRate: number };

/** Two opponents' record against each other. `winsA` belongs to `playerIds[0]`. */
export type Rivalry = { playerIds: [string, string]; winsA: number; winsB: number; played: number };

/** The state of the race at the top of the table. */
export type Throne = {
  leaderId: string;
  /** Win-rate gap to the next ranked player, in percentage points; null if nobody else is ranked yet. */
  leadPoints: number | null;
  challengerId: string | null;
  /** Wins the challenger would need to level with the leader; 0 when they already have as many. */
  winsToLevel: number;
};

/** Someone on a run worth chasing (wins) or worth escaping (losses). */
export type StreakCall = { playerId: string; streak: number; kind: "win" | "loss" };

export type Leaderboard = {
  rows: LeaderboardRow[];
  mostWins: LeaderboardRow | null;
  bestStreak: LeaderboardRow | null;
  biggestPointDiff: LeaderboardRow | null;
  bestPartnership: PartnerRecord | null;
  topEarner: LeaderboardRow | null;
  rivalries: Rivalry[];
  throne: Throne | null;
  streakCall: StreakCall | null;
  matchCount: number;
};

export const MIN_MATCHES_FOR_RANK = 3;
const MIN_PARTNER_MATCHES = 2;
const MIN_RIVALRY_MATCHES = 2;
const MAX_RIVALRIES = 3;
const MIN_STREAK_CALL = 3;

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
      currentStreak: 0, bestStreak: 0, form: [], netPaise: 0, qualified: false, run: 0,
    });
  }
  const partners = new Map<string, PartnerRecord>();
  const rivalries = new Map<string, Rivalry>();

  for (const match of matches) {
    const stake = getMatchStakePerPlayerPaise(match);
    // Head to head: every player on the winning side beat every player on the other side.
    for (const a of match.teamAPlayerIds) {
      for (const b of match.teamBPlayerIds) {
        const [x, y] = a < b ? [a, b] : [b, a];
        const key = `${x}:${y}`;
        const record = rivalries.get(key) ?? { playerIds: [x, y] as [string, string], winsA: 0, winsB: 0, played: 0 };
        record.played += 1;
        const winner = match.winningTeam === "A" ? a : b;
        if (winner === x) record.winsA += 1; else record.winsB += 1;
        rivalries.set(key, record);
      }
    }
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
        row.netPaise += side.won ? stake : -stake;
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

  const rivalryList = [...rivalries.values()]
    .filter((record) => record.played >= MIN_RIVALRY_MATCHES && rowsHavePlayer(rows, record))
    // Most meetings first, then the closest contest (smallest gap between the two).
    .sort((a, b) => b.played - a.played || Math.abs(a.winsA - a.winsB) - Math.abs(b.winsA - b.winsB))
    .slice(0, MAX_RIVALRIES);

  const qualified = list.filter((row) => row.qualified && row.played > 0);
  const leader = qualified[0] ?? null;
  const second = qualified[1] ?? null;
  const throne: Throne | null = leader
    ? {
      leaderId: leader.playerId,
      leadPoints: second ? leader.winRate - second.winRate : null,
      challengerId: second?.playerId ?? null,
      winsToLevel: second ? Math.max(0, leader.wins - second.wins) : 0,
    }
    : null;

  let streakCall: StreakCall | null = null;
  for (const row of list) {
    if (Math.abs(row.currentStreak) < MIN_STREAK_CALL) continue;
    if (streakCall === null || Math.abs(row.currentStreak) > Math.abs(streakCall.streak)) {
      streakCall = { playerId: row.playerId, streak: Math.abs(row.currentStreak), kind: row.currentStreak > 0 ? "win" : "loss" };
    }
  }

  return {
    rows: list,
    mostWins: pick(list, (row) => row.wins),
    bestStreak: pick(list, (row) => row.bestStreak),
    biggestPointDiff: pick(list, (row) => row.pointDiff),
    bestPartnership,
    topEarner: pick(list, (row) => row.netPaise),
    rivalries: rivalryList,
    throne,
    streakCall,
    matchCount: matches.length,
  };
}

function rowsHavePlayer(rows: Map<string, unknown>, record: Rivalry): boolean {
  return rows.has(record.playerIds[0]) && rows.has(record.playerIds[1]);
}

/**
 * How far each player has moved in the ranking since the latest session: positive = climbed, negative = fell.
 * Only players ranked both before and after appear; empty when there is only one session to compare.
 */
export function rankMovement(
  playerIds: readonly string[],
  matches: readonly MatchRecord[],
  minMatches: number = MIN_MATCHES_FOR_RANK,
): Map<string, number> {
  const movement = new Map<string, number>();
  const ordered = [...matches].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const latest = ordered[ordered.length - 1];
  if (!latest) return movement;
  const before = ordered.filter((match) => match.sessionId !== latest.sessionId);
  if (before.length === 0) return movement;

  const positions = (list: readonly MatchRecord[]) => {
    const order = buildLeaderboard(playerIds, list, minMatches).rows.filter((row) => row.qualified);
    return new Map(order.map((row, index) => [row.playerId, index]));
  };
  const previous = positions(before);
  const current = positions(ordered);
  for (const [playerId, now] of current) {
    const was = previous.get(playerId);
    if (was !== undefined) movement.set(playerId, was - now);
  }
  return movement;
}
