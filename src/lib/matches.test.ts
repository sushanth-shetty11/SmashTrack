import assert from "node:assert/strict";
import test from "node:test";
import { calculateBettingTransactions, generateTeams, matchSchema, type MatchRecord } from "./matches";

const players = [
  { id: "one", skillRating: 5 },
  { id: "two", skillRating: 5 },
  { id: "three", skillRating: 4 },
  { id: "four", skillRating: 3 },
];

test("balanced teams produce the best 5/5/4/3 rating split without duplicates", () => {
  const teams = generateTeams(players, "balanced", () => 0);

  assert.ok(teams);
  assert.equal(new Set([...teams.teamA, ...teams.teamB]).size, 4);
  const ratingById = new Map(players.map((player) => [player.id, player.skillRating]));
  const difference = Math.abs(
    teams.teamA.reduce((sum, id) => sum + (ratingById.get(id) ?? 0), 0)
    - teams.teamB.reduce((sum, id) => sum + (ratingById.get(id) ?? 0), 0),
  );
  assert.equal(difference, 1);
});

test("team generation refuses fewer than four or duplicate players", () => {
  assert.equal(generateTeams(players.slice(0, 3), "random"), null);
  assert.equal(generateTeams([...players, players[0]], "balanced"), null);
});

test("Team A wins create one person-to-person transaction per saved pair", () => {
  const match = {
    id: "00000000-0000-4000-8000-000000000001",
    sessionId: "00000000-0000-4000-8000-000000000002",
    matchNumber: 1,
    teamAPlayerIds: ["00000000-0000-4000-8000-000000000003", "00000000-0000-4000-8000-000000000004"],
    teamBPlayerIds: ["00000000-0000-4000-8000-000000000005", "00000000-0000-4000-8000-000000000006"],
    bettingPairs: [
      { id: "00000000-0000-4000-8000-000000000007", playerAId: "00000000-0000-4000-8000-000000000003", playerBId: "00000000-0000-4000-8000-000000000005", amountPaise: 5_000 },
      { id: "00000000-0000-4000-8000-000000000008", playerAId: "00000000-0000-4000-8000-000000000004", playerBId: "00000000-0000-4000-8000-000000000006", amountPaise: 5_000 },
    ],
    winningTeam: "A",
    status: "completed",
    createdAt: "2026-12-06T12:00:00.000Z",
    updatedAt: "2026-12-06T12:00:00.000Z",
  } as MatchRecord;

  assert.deepEqual(calculateBettingTransactions(match).map(({ fromPlayerId, toPlayerId, amountPaise }) => ({ fromPlayerId, toPlayerId, amountPaise })), [
    { fromPlayerId: "00000000-0000-4000-8000-000000000005", toPlayerId: "00000000-0000-4000-8000-000000000003", amountPaise: 5_000 },
    { fromPlayerId: "00000000-0000-4000-8000-000000000006", toPlayerId: "00000000-0000-4000-8000-000000000004", amountPaise: 5_000 },
  ]);

  const teamBWins = calculateBettingTransactions({ ...match, winningTeam: "B" });
  assert.deepEqual(teamBWins.map(({ fromPlayerId, toPlayerId, amountPaise }) => ({ fromPlayerId, toPlayerId, amountPaise })), [
    { fromPlayerId: "00000000-0000-4000-8000-000000000003", toPlayerId: "00000000-0000-4000-8000-000000000005", amountPaise: 5_000 },
    { fromPlayerId: "00000000-0000-4000-8000-000000000004", toPlayerId: "00000000-0000-4000-8000-000000000006", amountPaise: 5_000 },
  ]);
});

test("in-progress and abandoned matches create no betting transactions", () => {
  const match = {
    id: "00000000-0000-4000-8000-000000000001",
    sessionId: "00000000-0000-4000-8000-000000000002",
    matchNumber: 1,
    teamAPlayerIds: ["00000000-0000-4000-8000-000000000003", "00000000-0000-4000-8000-000000000004"],
    teamBPlayerIds: ["00000000-0000-4000-8000-000000000005", "00000000-0000-4000-8000-000000000006"],
    bettingPairs: [
      { id: "00000000-0000-4000-8000-000000000007", playerAId: "00000000-0000-4000-8000-000000000003", playerBId: "00000000-0000-4000-8000-000000000005", amountPaise: 5_000 },
      { id: "00000000-0000-4000-8000-000000000008", playerAId: "00000000-0000-4000-8000-000000000004", playerBId: "00000000-0000-4000-8000-000000000006", amountPaise: 5_000 },
    ],
    winningTeam: null,
    status: "in_progress",
    createdAt: "2026-12-06T12:00:00.000Z",
    updatedAt: "2026-12-06T12:00:00.000Z",
  } as MatchRecord;

  assert.equal(calculateBettingTransactions(match).length, 0);
  assert.equal(calculateBettingTransactions({ ...match, status: "abandoned" }).length, 0);
});

test("match schema rejects duplicate saved betting-pair identifiers", () => {
  const match = {
    id: "00000000-0000-4000-8000-000000000001",
    sessionId: "00000000-0000-4000-8000-000000000002",
    matchNumber: 1,
    teamAPlayerIds: ["00000000-0000-4000-8000-000000000003", "00000000-0000-4000-8000-000000000004"],
    teamBPlayerIds: ["00000000-0000-4000-8000-000000000005", "00000000-0000-4000-8000-000000000006"],
    bettingPairs: [
      { id: "00000000-0000-4000-8000-000000000007", playerAId: "00000000-0000-4000-8000-000000000003", playerBId: "00000000-0000-4000-8000-000000000005", amountPaise: 5_000 },
      { id: "00000000-0000-4000-8000-000000000007", playerAId: "00000000-0000-4000-8000-000000000004", playerBId: "00000000-0000-4000-8000-000000000006", amountPaise: 5_000 },
    ],
    winningTeam: null,
    status: "in_progress",
    createdAt: "2026-12-06T12:00:00.000Z",
    updatedAt: "2026-12-06T12:00:00.000Z",
  };

  assert.equal(matchSchema.safeParse(match).success, false);
});
