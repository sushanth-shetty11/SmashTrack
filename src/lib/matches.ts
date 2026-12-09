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
export type TeamMode = "random" | "balanced";
export type TeamCandidate = { id: string; skillRating: number };
export type BettingTransaction = {
  matchId: string;
  fromPlayerId: string;
  toPlayerId: string;
  amountPaise: number;
};

export function generateTeams(
  players: TeamCandidate[],
  mode: TeamMode,
  random: () => number = Math.random,
  previousPartnerships: Array<[string, string]> = [],
): { teamA: [string, string]; teamB: [string, string] } | null {
  if (players.length < 4 || new Set(players.map((player) => player.id)).size !== players.length) return null;

  if (mode === "random") {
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

  const existingPartnerships = new Set(previousPartnerships.map(([first, second]) => [first, second].sort().join(":")));
  let bestScore = Number.POSITIVE_INFINITY;
  const bestTeams: Array<{ teamA: [string, string]; teamB: [string, string] }> = [];

  const consider = (a: TeamCandidate, b: TeamCandidate, c: TeamCandidate, d: TeamCandidate) => {
    const options: Array<[[TeamCandidate, TeamCandidate], [TeamCandidate, TeamCandidate]]> = [
      [[a, b], [c, d]],
      [[a, c], [b, d]],
      [[a, d], [b, c]],
    ];
    for (const [teamA, teamB] of options) {
      const ratingDifference = Math.abs(teamA[0].skillRating + teamA[1].skillRating - teamB[0].skillRating - teamB[1].skillRating);
      const repeatCount = Number(existingPartnerships.has(teamA.map((player) => player.id).sort().join(":")))
        + Number(existingPartnerships.has(teamB.map((player) => player.id).sort().join(":")));
      const score = ratingDifference * 100 + repeatCount;
      if (score < bestScore) {
        bestScore = score;
        bestTeams.length = 0;
      }
      if (score === bestScore) {
        bestTeams.push({
          teamA: [teamA[0].id, teamA[1].id],
          teamB: [teamB[0].id, teamB[1].id],
        });
      }
    }
  };

  for (let first = 0; first < players.length - 3; first += 1) {
    for (let second = first + 1; second < players.length - 2; second += 1) {
      for (let third = second + 1; third < players.length - 1; third += 1) {
        for (let fourth = third + 1; fourth < players.length; fourth += 1) {
          consider(players[first], players[second], players[third], players[fourth]);
        }
      }
    }
  }

  return bestTeams[Math.floor(random() * bestTeams.length)] ?? null;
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
