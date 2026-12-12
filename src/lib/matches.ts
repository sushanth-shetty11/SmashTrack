import { z } from "zod";
import type { MatchFormat } from "@/lib/finance";

const uuid = z.string().uuid();

export const matchGameScoreSchema = z.object({
  gameNumber: z.number().int().positive(),
  teamAPoints: z.number().int().min(0).max(99),
  teamBPoints: z.number().int().min(0).max(99),
});

export type MatchGameScore = z.infer<typeof matchGameScoreSchema>;

export const matchSchema = z.object({
  id: uuid,
  sessionId: uuid,
  matchNumber: z.number().int().positive(),
  teamAPlayerIds: z.array(uuid).min(1).max(2),
  teamBPlayerIds: z.array(uuid).min(1).max(2),
  bettingPairs: z.array(
    z.object({ id: uuid, playerAId: uuid, playerBId: uuid, amountPaise: z.number().int().nonnegative() }),
  ).min(1).max(2),
  winningTeam: z.enum(["A", "B"]).nullable(),
  status: z.enum(["in_progress", "completed", "abandoned"]),
  gameScores: z.array(matchGameScoreSchema).max(7).optional(),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
}).refine((match) => match.teamAPlayerIds.length === match.teamBPlayerIds.length, {
  message: "Both sides must have the same number of players (1v1 or 2v2).",
}).refine((match) => {
  const allPlayers = [...match.teamAPlayerIds, ...match.teamBPlayerIds];
  return new Set(allPlayers).size === match.teamAPlayerIds.length * 2;
}, { message: "A match cannot include the same player twice." })
  .refine((match) => match.bettingPairs.length === match.teamAPlayerIds.length, {
    message: "Betting pairs must match the number of players per side.",
  })
  .refine((match) => {
    const assignedA = match.bettingPairs.map((pair) => pair.playerAId).sort();
    const assignedB = match.bettingPairs.map((pair) => pair.playerBId).sort();
    return assignedA.join() === [...match.teamAPlayerIds].sort().join()
      && assignedB.join() === [...match.teamBPlayerIds].sort().join();
  }, { message: "Each team member must appear in exactly one stake pair." })
  .refine((match) => new Set(match.bettingPairs.map((pair) => pair.id)).size === match.bettingPairs.length, {
    message: "Betting pair identifiers must be unique within a match.",
  })
  .refine((match) => (match.status === "completed") === (match.winningTeam !== null), {
    message: "Only completed matches have a winning team.",
  });

export const matchesSchema = z.array(matchSchema);
export type MatchRecord = z.infer<typeof matchSchema>;
export type TeamCandidate = { id: string; name?: string };
export type BettingTransaction = {
  matchId: string;
  fromPlayerId: string;
  toPlayerId: string;
  amountPaise: number;
};

export type FairTeamSuggestion = {
  format: MatchFormat;
  teamA: string[];
  teamB: string[];
  reasons: string[];
  matchupKey: string;
};

/** Derive match format ("1v1" or "2v2") from a match record's team size. */
export function getMatchFormat(match: Pick<MatchRecord, "teamAPlayerIds">): MatchFormat {
  return match.teamAPlayerIds.length === 1 ? "1v1" : "2v2";
}

/** Return the per-player stake in paise for a match (equal contribution per player). */
export function getMatchStakePerPlayerPaise(match: Pick<MatchRecord, "bettingPairs">): number {
  return match.bettingPairs[0]?.amountPaise ?? 0;
}

/** Summarize optional multi-game point scores (1, 3, 4+ games) into game wins, point diff, and suggested winner. */
export function summarizeGameScores(gameScores: readonly MatchGameScore[] | undefined): {
  gamesA: number;
  gamesB: number;
  pointsA: number;
  pointsB: number;
  winnerHint: "A" | "B" | null;
  gamesLabel: string;
  scoresLine: string;
} | null {
  if (!gameScores || gameScores.length === 0) return null;
  let gamesA = 0;
  let gamesB = 0;
  let pointsA = 0;
  let pointsB = 0;
  const parts: string[] = [];

  for (const game of gameScores) {
    pointsA += game.teamAPoints;
    pointsB += game.teamBPoints;
    if (game.teamAPoints > game.teamBPoints) gamesA += 1;
    else if (game.teamBPoints > game.teamAPoints) gamesB += 1;
    parts.push(`${game.teamAPoints}-${game.teamBPoints}`);
  }

  const winnerHint: "A" | "B" | null = gamesA > gamesB
    ? "A"
    : gamesB > gamesA
      ? "B"
      : pointsA > pointsB
        ? "A"
        : pointsB > pointsA
          ? "B"
          : null;

  return {
    gamesA,
    gamesB,
    pointsA,
    pointsB,
    winnerHint,
    gamesLabel: `${gamesA}–${gamesB}`,
    scoresLine: parts.join(", "),
  };
}

/** Build equal-contribution betting pairs with fresh UUIDs for 1v1 or 2v2 matches. */
export function buildEqualStakePairs(
  teamA: readonly string[],
  teamB: readonly string[],
  stakePerPlayerPaise: number,
): MatchRecord["bettingPairs"] {
  if (teamA.length !== teamB.length || (teamA.length !== 1 && teamA.length !== 2)) {
    throw new RangeError("Equal-stake pairs require 1v1 or 2v2 teams.");
  }
  return teamA.map((playerAId, index) => ({
    id: crypto.randomUUID(),
    playerAId,
    playerBId: teamB[index],
    amountPaise: stakePerPlayerPaise,
  }));
}

/** Format a clean pair label of one or two players without repeating "Team". */
export function formatPairNames(
  playerIds: readonly string[],
  playerName: (id: string) => string,
  separator = " & ",
): string {
  const names = playerIds.map((id) => {
    const raw = playerName(id).trim();
    return raw ? raw[0].toUpperCase() + raw.slice(1) : "";
  }).filter(Boolean);
  return names.join(separator);
}

/** Format a human-readable team label using actual player names. */
export function formatTeamName(
  playerIds: readonly string[],
  playerName: (id: string) => string,
  separator = " & ",
): string {
  const joined = formatPairNames(playerIds, playerName, separator);
  return joined ? `Team ${joined}` : "Team";
}

function pairKey(firstId: string, secondId: string): string {
  return firstId < secondId ? `${firstId}:${secondId}` : `${secondId}:${firstId}`;
}

export function buildMatchupKey(teamA: readonly string[], teamB: readonly string[]): string {
  const firstKey = [...teamA].sort().join(":");
  const secondKey = [...teamB].sort().join(":");
  return firstKey < secondKey ? `${firstKey}|${secondKey}` : `${secondKey}|${firstKey}`;
}

/** Count completed matches played per player in the current session. */
export function getSessionMatchCounts(
  playerIds: readonly string[],
  sessionMatches: readonly MatchRecord[],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const playerId of playerIds) {
    counts.set(playerId, 0);
  }
  const seenMatchIds = new Set<string>();
  for (const match of sessionMatches) {
    if (match.status !== "completed" || seenMatchIds.has(match.id)) continue;
    seenMatchIds.add(match.id);
    const participants = new Set([...match.teamAPlayerIds, ...match.teamBPlayerIds]);
    for (const playerId of participants) {
      counts.set(playerId, (counts.get(playerId) ?? 0) + 1);
    }
  }
  return counts;
}

/** Generate shuffled 1v1 or 2v2 teams from eligible unique players. */
export function generateRandomTeams(
  players: readonly TeamCandidate[],
  optionsOrRandom:
    | (() => number)
    | {
      format?: MatchFormat;
      excludedPlayerIds?: readonly string[];
      random?: () => number;
    } = Math.random,
): { teamA: string[]; teamB: string[] } | null {
  const format: MatchFormat = typeof optionsOrRandom === "function" ? "2v2" : (optionsOrRandom.format ?? "2v2");
  const random = typeof optionsOrRandom === "function" ? optionsOrRandom : (optionsOrRandom.random ?? Math.random);
  const excluded = typeof optionsOrRandom === "function"
    ? new Set<string>()
    : new Set(optionsOrRandom.excludedPlayerIds ?? []);

  if (new Set(players.map((player) => player.id)).size !== players.length) return null;
  const available = players.filter((player) => !excluded.has(player.id));
  const needed = format === "1v1" ? 2 : 4;
  if (available.length < needed) return null;

  const shuffled = [...available];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  if (format === "1v1") {
    return {
      teamA: [shuffled[0].id],
      teamB: [shuffled[1].id],
    };
  }
  return {
    teamA: [shuffled[0].id, shuffled[1].id],
    teamB: [shuffled[2].id, shuffled[3].id],
  };
}

/**
 * Suggest the next 1v1 or 2v2 matchup prioritizing:
 * 1) Equal match counts across available attendees
 * 2) Resting players who played in the latest match
 * 3) Maximizing new partnerships (playing WITH everyone in 2v2)
 * 4) Maximizing new opponents (playing AGAINST everyone)
 * 5) Avoiding previously cycled/skipped matchup keys
 */
export function suggestFairTeams(
  players: readonly TeamCandidate[],
  sessionMatches: readonly MatchRecord[],
  options: {
    format?: MatchFormat;
    excludedPlayerIds?: readonly string[];
    random?: () => number;
    avoidMatchupKey?: string | null;
    avoidMatchupKeys?: readonly string[];
  } = {},
): FairTeamSuggestion | null {
  const format: MatchFormat = options.format ?? "2v2";
  const random = options.random ?? Math.random;
  if (new Set(players.map((player) => player.id)).size !== players.length) {
    return null;
  }

  const excludedSet = new Set(options.excludedPlayerIds ?? []);
  const availablePlayers = players.filter((player) => !excludedSet.has(player.id));
  const needed = format === "1v1" ? 2 : 4;
  if (availablePlayers.length < needed) {
    return null;
  }

  const nameById = new Map(players.map((player) => [player.id, player.name?.trim() || "Player"]));
  const counts = getSessionMatchCounts(players.map((player) => player.id), sessionMatches);

  const orderedMatches = [...sessionMatches]
    .filter((match) => match.status !== "abandoned")
    .sort((a, b) => a.matchNumber - b.matchNumber);
  const latestMatch = orderedMatches[orderedMatches.length - 1] ?? null;
  const latestPlayers = new Set(
    latestMatch ? [...latestMatch.teamAPlayerIds, ...latestMatch.teamBPlayerIds] : [],
  );

  const partnershipCounts = new Map<string, number>();
  const opponentCounts = new Map<string, number>();
  const matchupCounts = new Map<string, number>();
  for (const match of orderedMatches) {
    if (match.teamAPlayerIds.length === 2) {
      const keyA = pairKey(match.teamAPlayerIds[0], match.teamAPlayerIds[1]);
      partnershipCounts.set(keyA, (partnershipCounts.get(keyA) ?? 0) + 1);
    }
    if (match.teamBPlayerIds.length === 2) {
      const keyB = pairKey(match.teamBPlayerIds[0], match.teamBPlayerIds[1]);
      partnershipCounts.set(keyB, (partnershipCounts.get(keyB) ?? 0) + 1);
    }
    for (const aId of match.teamAPlayerIds) {
      for (const bId of match.teamBPlayerIds) {
        const oppKey = pairKey(aId, bId);
        opponentCounts.set(oppKey, (opponentCounts.get(oppKey) ?? 0) + 1);
      }
    }
    const matchupKey = buildMatchupKey(match.teamAPlayerIds, match.teamBPlayerIds);
    matchupCounts.set(matchupKey, (matchupCounts.get(matchupKey) ?? 0) + 1);
  }

  // Today's form (wins minus losses this session) so stronger and weaker players end up on opposite sides.
  const form = new Map<string, number>();
  for (const match of orderedMatches) {
    if (match.status !== "completed" || !match.winningTeam) continue;
    const winners = match.winningTeam === "A" ? match.teamAPlayerIds : match.teamBPlayerIds;
    const losers = match.winningTeam === "A" ? match.teamBPlayerIds : match.teamAPlayerIds;
    for (const id of winners) form.set(id, (form.get(id) ?? 0) + 1);
    for (const id of losers) form.set(id, (form.get(id) ?? 0) - 1);
  }
  const teamForm = (ids: readonly string[]) => ids.reduce((sum, id) => sum + (form.get(id) ?? 0), 0);

  const avoidedKeys = new Set<string>(options.avoidMatchupKeys ?? []);
  if (options.avoidMatchupKey) {
    avoidedKeys.add(options.avoidMatchupKey);
  }

  // Keep combinatorial search fast even in large groups by focusing on the 12 lowest-count / rested players.
  const pool = [...availablePlayers]
    .sort((a, b) => {
      const diff = (counts.get(a.id) ?? 0) - (counts.get(b.id) ?? 0);
      if (diff !== 0) return diff;
      const restedDiff = Number(latestPlayers.has(a.id)) - Number(latestPlayers.has(b.id));
      if (restedDiff !== 0) return restedDiff;
      return random() - 0.5;
    })
    .slice(0, 12);

  type ScoredOption = {
    teamA: string[];
    teamB: string[];
    score: number;
    consecutiveCount: number;
    repeatPartners: number;
    repeatOpponents: number;
    repeatMatchup: number;
    balanceGap: number;
    matchupKey: string;
  };

  let bestScore = Number.POSITIVE_INFINITY;
  const bestOptions: ScoredOption[] = [];

  const recordCandidate = (
    teamA: string[],
    teamB: string[],
    baseScore: number,
    consecutiveCount: number,
  ) => {
    const matchupKey = buildMatchupKey(teamA, teamB);
    let repeatPartners = 0;
    let partnerSquare = 0;
    if (teamA.length === 2) {
      const pA = partnershipCounts.get(pairKey(teamA[0], teamA[1])) ?? 0;
      repeatPartners += pA;
      partnerSquare += pA * pA;
    }
    if (teamB.length === 2) {
      const pB = partnershipCounts.get(pairKey(teamB[0], teamB[1])) ?? 0;
      repeatPartners += pB;
      partnerSquare += pB * pB;
    }

    let repeatOpponents = 0;
    let opponentSquare = 0;
    for (const aId of teamA) {
      for (const bId of teamB) {
        const opp = opponentCounts.get(pairKey(aId, bId)) ?? 0;
        repeatOpponents += opp;
        opponentSquare += opp * opp;
      }
    }

    const repeatMatchup = matchupCounts.get(matchupKey) ?? 0;
    const avoidPenalty = avoidedKeys.has(matchupKey) ? 1 : 0;
    const balanceGap = Math.abs(teamForm(teamA) - teamForm(teamB));

    const score = baseScore
      + avoidPenalty * 50_000
      + consecutiveCount * 5_000
      + repeatPartners * 1_500
      + partnerSquare * 800
      + repeatMatchup * 600
      + repeatOpponents * 400
      + opponentSquare * 150
      + balanceGap * 700;

    if (score < bestScore) {
      bestScore = score;
      bestOptions.length = 0;
    }
    if (score === bestScore) {
      bestOptions.push({
        teamA,
        teamB,
        score,
        consecutiveCount,
        repeatPartners,
        repeatOpponents,
        repeatMatchup,
        balanceGap,
        matchupKey,
      });
    }
  };

  if (format === "1v1") {
    for (let i = 0; i < pool.length - 1; i += 1) {
      for (let j = i + 1; j < pool.length; j += 1) {
        const pair = [pool[i].id, pool[j].id];
        const playedValues = pair.map((id) => counts.get(id) ?? 0);
        const totalPlayed = playedValues[0] + playedValues[1];
        const sumSquares = playedValues[0] * playedValues[0] + playedValues[1] * playedValues[1];
        const consecutiveCount = pair.filter((id) => latestPlayers.has(id)).length;
        const baseScore = totalPlayed * 10_000_000 + sumSquares * 100_000;
        recordCandidate([pair[0]], [pair[1]], baseScore, consecutiveCount);
      }
    }
  } else {
    for (let i = 0; i < pool.length - 3; i += 1) {
      for (let j = i + 1; j < pool.length - 2; j += 1) {
        for (let k = j + 1; k < pool.length - 1; k += 1) {
          for (let l = k + 1; l < pool.length; l += 1) {
            const four = [pool[i].id, pool[j].id, pool[k].id, pool[l].id];
            const playedValues = four.map((id) => counts.get(id) ?? 0);
            const totalPlayed = playedValues.reduce((sum, value) => sum + value, 0);
            const sumSquares = playedValues.reduce((sum, value) => sum + value * value, 0);
            const consecutiveCount = four.filter((id) => latestPlayers.has(id)).length;
            const baseScore = totalPlayed * 10_000_000 + sumSquares * 100_000;
            const splits: Array<[string[], string[]]> = [
              [[four[0], four[1]], [four[2], four[3]]],
              [[four[0], four[2]], [four[1], four[3]]],
              [[four[0], four[3]], [four[1], four[2]]],
            ];
            for (const [teamA, teamB] of splits) {
              recordCandidate(teamA, teamB, baseScore, consecutiveCount);
            }
          }
        }
      }
    }
  }

  const chosen = bestOptions[Math.floor(random() * bestOptions.length)];
  if (!chosen) return null;

  const chosenIds = [...chosen.teamA, ...chosen.teamB];
  const availablePlayedCounts = availablePlayers.map((player) => counts.get(player.id) ?? 0);
  const minCount = Math.min(...availablePlayedCounts);
  const maxCount = Math.max(...availablePlayedCounts);
  const reasons: string[] = [];

  if (minCount < maxCount) {
    const lowestChosenNames = chosenIds
      .filter((id) => (counts.get(id) ?? 0) === minCount)
      .map((id) => nameById.get(id) ?? "Player");
    if (lowestChosenNames.length > 0) {
      const list = lowestChosenNames.length === 1
        ? `${lowestChosenNames[0]} has`
        : lowestChosenNames.length === 2
          ? `${lowestChosenNames[0]} and ${lowestChosenNames[1]} have`
          : `${lowestChosenNames.slice(0, -1).join(", ")} and ${lowestChosenNames[lowestChosenNames.length - 1]} have`;
      reasons.push(`${list} played fewer matches (${minCount}).`);
    }
    reasons.push("This combination balances session court time.");
  } else if (minCount === 0) {
    reasons.push("Everyone is starting fresh — opening pairing selected.");
  } else {
    reasons.push("Everyone has equal matches — rotated for fresh pairings.");
  }

  if (latestPlayers.size > 0) {
    const restedNames = chosenIds
      .filter((id) => !latestPlayers.has(id))
      .map((id) => nameById.get(id) ?? "Player");
    if (restedNames.length > 0 && minCount === maxCount) {
      const list = restedNames.length === 1
        ? restedNames[0]
        : `${restedNames.slice(0, -1).join(", ")} and ${restedNames[restedNames.length - 1]}`;
      reasons.push(`Brings in rested ${restedNames.length === 1 ? "player" : "players"} (${list}).`);
    }
  }

  if (orderedMatches.length > 0 && format === "2v2" && chosen.repeatPartners === 0) {
    reasons.push("New partner combinations — players haven't teamed up yet.");
  } else if (orderedMatches.length > 0 && chosen.repeatOpponents === 0) {
    reasons.push("Fresh opponents who haven't faced each other yet.");
  } else if (orderedMatches.length > 0 && chosen.repeatMatchup === 0) {
    reasons.push("Avoids repeating an earlier matchup.");
  }
  if (form.size > 0 && chosen.balanceGap === 0 && [...form.values()].some((value) => value !== 0)) {
    reasons.push("Teams are evenly matched on today's results.");
  }

  return {
    format,
    teamA: chosen.teamA,
    teamB: chosen.teamB,
    reasons: reasons.slice(0, 3),
    matchupKey: chosen.matchupKey,
  };
}

export function calculateBettingTransactions(match: MatchRecord): BettingTransaction[] {
  if (match.status !== "completed" || !match.winningTeam) return [];
  return match.bettingPairs
    .filter((pair) => pair.amountPaise > 0)
    .map((pair) => {
      const winnerId = match.winningTeam === "A" ? pair.playerAId : pair.playerBId;
      const loserId = match.winningTeam === "A" ? pair.playerBId : pair.playerAId;
      return {
        matchId: match.id,
        fromPlayerId: loserId,
        toPlayerId: winnerId,
        amountPaise: pair.amountPaise,
      };
    });
}
