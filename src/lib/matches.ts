import { z } from "zod";

const uuid = z.string().uuid();

export const matchSchema = z.object({
  id: uuid,
  sessionId: uuid,
  matchNumber: z.number().int().positive(),
  teamAPlayerIds: z.tuple([uuid, uuid]),
  teamBPlayerIds: z.tuple([uuid, uuid]),
  bettingPairs: z.tuple([
    z.object({ id: uuid, playerAId: uuid, playerBId: uuid, amountPaise: z.number().int().nonnegative() }),
    z.object({ id: uuid, playerAId: uuid, playerBId: uuid, amountPaise: z.number().int().nonnegative() }),
  ]),
  winningTeam: z.enum(["A", "B"]).nullable(),
  status: z.enum(["in_progress", "completed", "abandoned"]),
  createdAt: z.string().datetime({ offset: true }),
  updatedAt: z.string().datetime({ offset: true }),
}).refine((match) => {
  const allPlayers = [...match.teamAPlayerIds, ...match.teamBPlayerIds];
  return new Set(allPlayers).size === 4;
}, { message: "A doubles match must contain four unique players." })
  .refine((match) => {
    const assignedA = match.bettingPairs.map((pair) => pair.playerAId).sort();
    const assignedB = match.bettingPairs.map((pair) => pair.playerBId).sort();
    return assignedA.join() === [...match.teamAPlayerIds].sort().join()
      && assignedB.join() === [...match.teamBPlayerIds].sort().join();
  }, { message: "Each team member must appear in exactly one betting pair." })
  .refine((match) => new Set(match.bettingPairs.map((pair) => pair.id)).size === 2, {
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
  teamA: [string, string];
  teamB: [string, string];
  reasons: string[];
  matchupKey: string;
};

/** Format a clean pair label of the two players without repeating "Team". */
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

/** Format a human-readable doubles team label using actual player names. */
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

export function buildMatchupKey(teamA: readonly [string, string], teamB: readonly [string, string]): string {
  const firstKey = pairKey(teamA[0], teamA[1]);
  const secondKey = pairKey(teamB[0], teamB[1]);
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

/** Generate shuffled doubles teams from four or more unique players. */
export function generateRandomTeams(
  players: readonly TeamCandidate[],
  random: () => number = Math.random,
): { teamA: [string, string]; teamB: [string, string] } | null {
  if (players.length < 4 || new Set(players.map((player) => player.id)).size !== players.length) return null;
  const shuffled = [...players];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return {
    teamA: [shuffled[0].id, shuffled[1].id],
    teamB: [shuffled[2].id, shuffled[3].id],
  };
}

/**
 * Suggest the next doubles matchup prioritizing equal participation, resting consecutive players,
 * and varying partnerships/matchups rather than subjective ratings.
 */
export function suggestFairTeams(
  players: readonly TeamCandidate[],
  sessionMatches: readonly MatchRecord[],
  options: {
    random?: () => number;
    avoidMatchupKey?: string | null;
  } = {},
): FairTeamSuggestion | null {
  const random = options.random ?? Math.random;
  if (players.length < 4 || new Set(players.map((player) => player.id)).size !== players.length) {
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
  const matchupCounts = new Map<string, number>();
  for (const match of orderedMatches) {
    const keyA = pairKey(match.teamAPlayerIds[0], match.teamAPlayerIds[1]);
    const keyB = pairKey(match.teamBPlayerIds[0], match.teamBPlayerIds[1]);
    partnershipCounts.set(keyA, (partnershipCounts.get(keyA) ?? 0) + 1);
    partnershipCounts.set(keyB, (partnershipCounts.get(keyB) ?? 0) + 1);
    const matchupKey = buildMatchupKey(match.teamAPlayerIds, match.teamBPlayerIds);
    matchupCounts.set(matchupKey, (matchupCounts.get(matchupKey) ?? 0) + 1);
  }

  // Keep combinatorial search fast even in large groups by focusing on the 12 lowest-count / rested players.
  const pool = [...players]
    .sort((a, b) => {
      const diff = (counts.get(a.id) ?? 0) - (counts.get(b.id) ?? 0);
      if (diff !== 0) return diff;
      const restedDiff = Number(latestPlayers.has(a.id)) - Number(latestPlayers.has(b.id));
      if (restedDiff !== 0) return restedDiff;
      return random() - 0.5;
    })
    .slice(0, 12);

  type ScoredOption = {
    teamA: [string, string];
    teamB: [string, string];
    score: number;
    consecutiveCount: number;
    repeatPartners: number;
    repeatMatchup: number;
    matchupKey: string;
  };

  let bestScore = Number.POSITIVE_INFINITY;
  const bestOptions: ScoredOption[] = [];

  const evaluateSplit = (p1: string, p2: string, p3: string, p4: string, baseScore: number, consecutiveCount: number) => {
    const splits: Array<[[string, string], [string, string]]> = [
      [[p1, p2], [p3, p4]],
      [[p1, p3], [p2, p4]],
      [[p1, p4], [p2, p3]],
    ];
    for (const [teamA, teamB] of splits) {
      const keyA = pairKey(teamA[0], teamA[1]);
      const keyB = pairKey(teamB[0], teamB[1]);
      const matchupKey = buildMatchupKey(teamA, teamB);
      const repeatPartners = (partnershipCounts.get(keyA) ?? 0) + (partnershipCounts.get(keyB) ?? 0);
      const repeatMatchup = matchupCounts.get(matchupKey) ?? 0;
      const avoidCurrentPenalty = options.avoidMatchupKey && matchupKey === options.avoidMatchupKey ? 1 : 0;

      const score = baseScore
        + avoidCurrentPenalty * 5_000
        + repeatMatchup * 300
        + repeatPartners * 40;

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
          repeatMatchup,
          matchupKey,
        });
      }
    }
  };

  for (let i = 0; i < pool.length - 3; i += 1) {
    for (let j = i + 1; j < pool.length - 2; j += 1) {
      for (let k = j + 1; k < pool.length - 1; k += 1) {
        for (let l = k + 1; l < pool.length; l += 1) {
          const four = [pool[i].id, pool[j].id, pool[k].id, pool[l].id];
          const playedValues = four.map((id) => counts.get(id) ?? 0);
          const totalPlayed = playedValues.reduce((sum, value) => sum + value, 0);
          const sumSquares = playedValues.reduce((sum, value) => sum + value * value, 0);
          const consecutiveCount = four.filter((id) => latestPlayers.has(id)).length;
          const baseScore = totalPlayed * 10_000_000 + sumSquares * 100_000 + consecutiveCount * 2_000;
          evaluateSplit(four[0], four[1], four[2], four[3], baseScore, consecutiveCount);
        }
      }
    }
  }

  const chosen = bestOptions[Math.floor(random() * bestOptions.length)];
  if (!chosen) return null;

  const chosenIds = [...chosen.teamA, ...chosen.teamB];
  const allPlayedCounts = players.map((player) => counts.get(player.id) ?? 0);
  const minCount = Math.min(...allPlayedCounts);
  const maxCount = Math.max(...allPlayedCounts);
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
    reasons.push("This combination helps balance session court time.");
  } else if (minCount === 0) {
    reasons.push("Everyone is starting fresh — randomized pairs for the opening game.");
  } else {
    reasons.push("Everyone has played equal matches — rotated teams for variety.");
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

  if (orderedMatches.length > 0 && chosen.repeatPartners === 0) {
    reasons.push("Fresh pairings without repeating earlier partners.");
  } else if (orderedMatches.length > 0 && chosen.repeatMatchup === 0) {
    reasons.push("Avoids repeating the exact same 2v2 matchup.");
  }

  return {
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
