import assert from "node:assert/strict";
import test from "node:test";
import { buildLeaderboard, filterMatchesForPeriod, filterMatchesForScope, rankMovement } from "./leaderboard";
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


test("adds up money won and lost on stakes", () => {
  const ms = [match(["a"], ["b"], "A", day(1)), match(["a"], ["b"], "A", day(2)), match(["a"], ["b"], "B", day(3))];
  const board = buildLeaderboard(["a", "b"], ms);
  assert.equal(board.rows.find((row) => row.playerId === "a")!.netPaise, 1000);
  assert.equal(board.rows.find((row) => row.playerId === "b")!.netPaise, -1000);
  assert.equal(board.topEarner?.playerId, "a");
});

test("records head to head between opponents and keeps the busiest rivalries", () => {
  const ms = [
    match(["a"], ["b"], "A", day(1)),
    match(["a"], ["b"], "B", day(2)),
    match(["a"], ["b"], "A", day(3)),
    match(["a"], ["c"], "A", day(4)),
  ];
  const { rivalries } = buildLeaderboard(["a", "b", "c"], ms);
  assert.equal(rivalries.length, 1); // a v c met only once
  const [rivalry] = rivalries;
  assert.deepEqual(rivalry.playerIds, ["a", "b"]);
  assert.deepEqual([rivalry.winsA, rivalry.winsB, rivalry.played], [2, 1, 3]);
});

test("doubles partners never count as rivals", () => {
  const ms = [match(["a", "b"], ["c", "d"], "A", day(1)), match(["a", "b"], ["c", "d"], "A", day(2))];
  const pairs = buildLeaderboard(["a", "b", "c", "d"], ms).rivalries.map((r) => r.playerIds.join(""));
  assert.ok(!pairs.includes("ab") && !pairs.includes("cd"));
  assert.ok(pairs.includes("ac"));
});

test("describes the throne race and a streak worth calling out", () => {
  const ms = [
    match(["a"], ["b"], "A", day(1)),
    match(["a"], ["b"], "A", day(2)),
    match(["a"], ["b"], "A", day(3)),
    match(["a"], ["b"], "B", day(4)),
    match(["a"], ["b"], "A", day(5)),
  ];
  const board = buildLeaderboard(["a", "b"], ms);
  assert.equal(board.throne?.leaderId, "a");
  assert.equal(board.throne?.challengerId, "b");
  assert.equal(board.throne?.winsToLevel, 3);
  assert.ok(Math.round(board.throne!.leadPoints!) === 60);
  assert.equal(board.streakCall, null); // the latest results are a loss then a win: no run of 3 to call out
});

test("calls out a long current streak", () => {
  const ms = [1, 2, 3, 4].map((n) => match(["a"], ["b"], "A", day(n)));
  assert.deepEqual(buildLeaderboard(["a", "b"], ms).streakCall, { playerId: "a", streak: 4, kind: "win" });
  const losing = buildLeaderboard(["b", "a"], ms).rows.find((row) => row.playerId === "b")!;
  assert.equal(losing.currentStreak, -4);
});

test("shows who climbed or fell since the latest session", () => {
  const s1 = "00000000-0000-4000-8000-000000000001";
  const s2 = "00000000-0000-4000-8000-000000000002";
  const inSession = (m: MatchRecord, sessionId: string) => ({ ...m, sessionId });
  const ms = [
    inSession(match(["a"], ["b"], "A", day(1)), s1), inSession(match(["a"], ["b"], "A", day(2)), s1), inSession(match(["a"], ["b"], "A", day(3)), s1),
    inSession(match(["a"], ["b"], "B", day(4)), s2), inSession(match(["a"], ["b"], "B", day(5)), s2), inSession(match(["a"], ["b"], "B", day(6)), s2), inSession(match(["a"], ["b"], "B", day(7)), s2),
  ];
  const move = rankMovement(["a", "b"], ms, 3);
  assert.equal(move.get("b"), 1);
  assert.equal(move.get("a"), -1);
  assert.equal(rankMovement(["a", "b"], ms.slice(0, 3), 3).size, 0);
});
