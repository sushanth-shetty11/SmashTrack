import assert from "node:assert/strict";
import test from "node:test";
import { buildLeaderboard, filterMatchesForPeriod, filterMatchesForScope } from "./leaderboard";
import type { MatchRecord } from "./matches";

let counter = 0;
function match(teamA: string[], teamB: string[], winningTeam: "A" | "B", createdAt: string, scores: Array<[number, number]> = []): MatchRecord {
  counter += 1;
  const pair = (a: string, b: string) => ({ id: crypto.randomUUID(), playerAId: a, playerBId: b, amountPaise: 1000 });
  return {
    id: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    matchNumber: counter,
    teamAPlayerIds: teamA,
    teamBPlayerIds: teamB,
    bettingPairs: teamA.map((id, index) => pair(id, teamB[index])),
    winningTeam,
    status: "completed",
    gameScores: scores.map(([a, b], index) => ({ gameNumber: index + 1, teamAPoints: a, teamBPoints: b })),
    createdAt,
    updatedAt: createdAt,
  } as MatchRecord;
}

const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}T10:00:00.000Z`;

test("ranks qualified players by win rate and puts unqualified players last", () => {
  const ms = [
    match(["a", "b"], ["c", "d"], "A", day(1)),
    match(["a", "b"], ["c", "d"], "A", day(2)),
    match(["a", "c"], ["b", "d"], "B", day(3)),
  ];
  const board = buildLeaderboard(["a", "b", "c", "d", "e"], ms, 3);
  assert.deepEqual(board.rows.map((row) => row.playerId).slice(0, 4), ["b", "a", "d", "c"]);
  assert.equal(board.rows[4].playerId, "e");
  assert.equal(board.rows[4].qualified, false);
});

test("tracks streaks, form and point difference", () => {
  const ms = [
    match(["a"], ["b"], "A", day(1), [[11, 5]]),
    match(["a"], ["b"], "A", day(2), [[11, 9]]),
    match(["a"], ["b"], "B", day(3), [[7, 11]]),
  ];
  const board = buildLeaderboard(["a", "b"], ms);
  const a = board.rows.find((row) => row.playerId === "a")!;
  assert.equal(a.bestStreak, 2);
  assert.equal(a.currentStreak, -1);
  assert.deepEqual(a.form, ["W", "W", "L"]);
  assert.equal(a.pointDiff, 6 + 2 - 4);
  assert.equal(board.biggestPointDiff?.playerId, "a");
});

test("finds the best partnership only after enough matches together", () => {
  const ms = [match(["a", "b"], ["c", "d"], "A", day(1))];
  assert.equal(buildLeaderboard(["a", "b", "c", "d"], ms).bestPartnership, null);
  ms.push(match(["a", "b"], ["c", "d"], "A", day(2)));
  const best = buildLeaderboard(["a", "b", "c", "d"], ms).bestPartnership;
  assert.deepEqual(best?.playerIds.slice().sort(), ["a", "b"]);
  assert.equal(best?.winRate, 100);
});

test("month filter keeps only this month's completed matches, oldest first", () => {
  const ms = [
    match(["a"], ["b"], "A", "2026-11-30T10:00:00.000Z"),
    match(["a"], ["b"], "A", day(5)),
    { ...match(["a"], ["b"], "A", day(2)), status: "abandoned", winningTeam: null } as MatchRecord,
    match(["a"], ["b"], "B", day(3)),
  ];
  const kept = filterMatchesForPeriod(ms, "month", new Date("2026-12-12T00:00:00Z"));
  assert.equal(kept.length, 2);
  assert.equal(kept[0].createdAt, day(3));
});

test("session scope keeps only that session's completed matches", () => {
  const first = match(["a"], ["b"], "A", day(1));
  const second = match(["a"], ["b"], "B", day(2));
  const kept = filterMatchesForScope([first, second], `session:${second.sessionId}`);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].id, second.id);
});
