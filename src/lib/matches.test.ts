import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateBettingTransactions,
  formatTeamName,
  generateRandomTeams,
  getSessionMatchCounts,
  matchSchema,
  suggestFairTeams,
  type MatchRecord,
} from "./matches";

const ids = {
  session: "00000000-0000-4000-8000-000000000002",
  sushanth: "00000000-0000-4000-8000-000000000011",
  prajwal: "00000000-0000-4000-8000-000000000012",
  kiran: "00000000-0000-4000-8000-000000000013",
  nithin: "00000000-0000-4000-8000-000000000014",
  abel: "00000000-0000-4000-8000-000000000015",
  rahul: "00000000-0000-4000-8000-000000000016",
};

function makeMatch(
  matchNumber: number,
  teamA: [string, string],
  teamB: [string, string],
  status: MatchRecord["status"] = "completed",
  winningTeam: "A" | "B" | null = status === "completed" ? "A" : null,
): MatchRecord {
  const suffix = String(matchNumber + 20).padStart(12, "0");
  return {
    id: `00000000-0000-4000-8000-${suffix}`,
    sessionId: ids.session,
    matchNumber,
    teamAPlayerIds: teamA,
    teamBPlayerIds: teamB,
    bettingPairs: [
      { id: `10000000-0000-4000-8000-${suffix}`, playerAId: teamA[0], playerBId: teamB[0], amountPaise: 5_000 },
      { id: `20000000-0000-4000-8000-${suffix}`, playerAId: teamA[1], playerBId: teamB[1], amountPaise: 5_000 },
    ],
    winningTeam,
    status,
    createdAt: "2026-12-06T12:00:00.000Z",
    updatedAt: "2026-12-06T12:00:00.000Z",
  };
}

test("formatTeamName renders actual player names cleanly", () => {
  const names = new Map([
    [ids.sushanth, "Sushanth"],
    [ids.prajwal, "Prajwal"],
  ]);
  assert.equal(
    formatTeamName([ids.sushanth, ids.prajwal], (id) => names.get(id) ?? "Player"),
    "Team Sushanth & Prajwal",
  );
});

test("random team generation returns four unique players and refuses fewer than four", () => {
  const roster = [
    { id: ids.sushanth, name: "Sushanth" },
    { id: ids.prajwal, name: "Prajwal" },
    { id: ids.kiran, name: "Kiran" },
    { id: ids.nithin, name: "Nithin" },
  ];
  const teams = generateRandomTeams(roster, () => 0);
  assert.ok(teams);
  assert.equal(new Set([...teams.teamA, ...teams.teamB]).size, 4);
  assert.equal(generateRandomTeams(roster.slice(0, 3)), null);
  assert.equal(generateRandomTeams([...roster, roster[0]]), null);
});

test("session match counts increment for completed participants only and update on edits/deletes", () => {
  const allPlayers = [ids.sushanth, ids.prajwal, ids.kiran, ids.nithin, ids.abel];
  const m1 = makeMatch(1, [ids.sushanth, ids.prajwal], [ids.kiran, ids.nithin], "completed", "A");
  const m2Cancelled = makeMatch(2, [ids.sushanth, ids.abel], [ids.kiran, ids.nithin], "abandoned", null);
  const m3Live = makeMatch(3, [ids.prajwal, ids.abel], [ids.kiran, ids.nithin], "in_progress", null);

  const counts = getSessionMatchCounts(allPlayers, [m1, m2Cancelled, m3Live]);
  assert.equal(counts.get(ids.sushanth), 1);
  assert.equal(counts.get(ids.prajwal), 1);
  assert.equal(counts.get(ids.kiran), 1);
  assert.equal(counts.get(ids.nithin), 1);
  assert.equal(counts.get(ids.abel), 0);

  // Reversing/deleting m1 drops counts back to 0.
  const afterDelete = getSessionMatchCounts(allPlayers, [m2Cancelled]);
  assert.equal(afterDelete.get(ids.sushanth), 0);
  assert.equal(afterDelete.get(ids.abel), 0);
});

test("suggestFairTeams prioritizes players with fewer completed matches and avoids repeated pairs", () => {
  const roster = [
    { id: ids.sushanth, name: "Sushanth" },
    { id: ids.prajwal, name: "Prajwal" },
    { id: ids.kiran, name: "Kiran" },
    { id: ids.nithin, name: "Nithin" },
    { id: ids.abel, name: "Abel" },
    { id: ids.rahul, name: "Rahul" },
  ];
  // Matches played: Sushanth=3, Kiran=3, Prajwal=2, Rahul=2, Nithin=1, Abel=1
  const history = [
    makeMatch(1, [ids.sushanth, ids.kiran], [ids.prajwal, ids.rahul]),
    makeMatch(2, [ids.sushanth, ids.kiran], [ids.prajwal, ids.nithin]),
    makeMatch(3, [ids.sushanth, ids.kiran], [ids.rahul, ids.abel]),
  ];

  const suggestion = suggestFairTeams(roster, history, { random: () => 0 });
  assert.ok(suggestion);
  const picked = new Set([...suggestion.teamA, ...suggestion.teamB]);
  assert.equal(picked.size, 4);
  // Nithin(1), Abel(1), Prajwal(2), Rahul(2) must be picked before Sushanth(3) and Kiran(3).
  assert.ok(picked.has(ids.nithin));
  assert.ok(picked.has(ids.abel));
  assert.ok(picked.has(ids.prajwal));
  assert.ok(picked.has(ids.rahul));
  assert.ok(!picked.has(ids.sushanth));
  assert.ok(!picked.has(ids.kiran));
  assert.ok(suggestion.reasons.some((reason) => reason.includes("fewer matches")));
});

test("first team win and second team win create exact per-pair transactions", () => {
  const match = makeMatch(1, [ids.sushanth, ids.prajwal], [ids.kiran, ids.nithin], "completed", "A");

  assert.deepEqual(calculateBettingTransactions(match).map(({ fromPlayerId, toPlayerId, amountPaise }) => ({ fromPlayerId, toPlayerId, amountPaise })), [
    { fromPlayerId: ids.kiran, toPlayerId: ids.sushanth, amountPaise: 5_000 },
    { fromPlayerId: ids.nithin, toPlayerId: ids.prajwal, amountPaise: 5_000 },
  ]);

  const teamBWins = calculateBettingTransactions({ ...match, winningTeam: "B" });
  assert.deepEqual(teamBWins.map(({ fromPlayerId, toPlayerId, amountPaise }) => ({ fromPlayerId, toPlayerId, amountPaise })), [
    { fromPlayerId: ids.sushanth, toPlayerId: ids.kiran, amountPaise: 5_000 },
    { fromPlayerId: ids.prajwal, toPlayerId: ids.nithin, amountPaise: 5_000 },
  ]);
});

test("in-progress and abandoned matches create no betting transactions", () => {
  const match = makeMatch(1, [ids.sushanth, ids.prajwal], [ids.kiran, ids.nithin], "in_progress", null);
  assert.equal(calculateBettingTransactions(match).length, 0);
  assert.equal(calculateBettingTransactions({ ...match, status: "abandoned" }).length, 0);
});

test("match schema rejects duplicate saved betting-pair identifiers", () => {
  const base = makeMatch(1, [ids.sushanth, ids.prajwal], [ids.kiran, ids.nithin], "in_progress", null);
  const duplicatePairMatch = {
    ...base,
    bettingPairs: [
      base.bettingPairs[0],
      { ...base.bettingPairs[1], id: base.bettingPairs[0].id },
    ],
  };

  assert.equal(matchSchema.safeParse(duplicatePairMatch).success, false);
});
