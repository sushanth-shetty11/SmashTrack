import assert from "node:assert/strict";
import test from "node:test";
import { calculatePlayerStatistics, calculateSessionMvp, getHeadToHead, getLeaderboards, getRecentForm } from "./statistics";
import type { BadmintonSession } from "./finance";
import type { MatchRecord } from "./matches";

const ids = {
  session: "00000000-0000-4000-8000-000000000001",
  a: "00000000-0000-4000-8000-000000000002",
  b: "00000000-0000-4000-8000-000000000003",
  c: "00000000-0000-4000-8000-000000000004",
  d: "00000000-0000-4000-8000-000000000005",
};

function makeMatch(matchNumber: number, winningTeam: "A" | "B"): MatchRecord {
  const suffix = String(matchNumber + 5).padStart(12, "0");
  const id = `00000000-0000-4000-8000-${suffix}`;
  return {
    id,
    sessionId: ids.session,
    matchNumber,
    teamAPlayerIds: [ids.a, ids.b],
    teamBPlayerIds: [ids.c, ids.d],
    bettingPairs: [
      { id: `10000000-0000-4000-8000-${suffix}`, playerAId: ids.a, playerBId: ids.c, amountPaise: 5_000 },
      { id: `20000000-0000-4000-8000-${suffix}`, playerAId: ids.b, playerBId: ids.d, amountPaise: 5_000 },
    ],
    winningTeam,
    status: "completed",
    createdAt: `2026-12-0${matchNumber}T12:00:00.000Z`,
    updatedAt: `2026-12-0${matchNumber}T12:00:00.000Z`,
  };
}

const session: BadmintonSession = {
  id: ids.session,
  name: "Sunday Badminton",
  sessionDate: "2026-12-06",
  startTime: "19:00",
  endTime: "21:00",
  courtCostPaise: 60_000,
  bookedByPlayerId: ids.a,
  defaultBetPaise: 5_000,
  status: "completed",
  playerIds: [ids.a, ids.b, ids.c, ids.d],
  playersConfirmed: true,
  workflowStep: "summary",
  draftTeamAPlayerIds: [],
  draftTeamBPlayerIds: [],
  draftBettingPairs: [],
  courtPayments: [],
  createdAt: "2026-12-06T12:00:00.000Z",
};

test("player totals keep court balance separate from betting net", () => {
  const stats = calculatePlayerStatistics(ids.a, [makeMatch(1, "A")], [session]);

  assert.equal(stats.matchesPlayed, 1);
  assert.equal(stats.wins, 1);
  assert.equal(stats.losses, 0);
  assert.equal(stats.bettingWonPaise, 5_000);
  assert.equal(stats.bettingLostPaise, 0);
  assert.equal(stats.netBettingPaise, 5_000);
  assert.equal(stats.courtBalancePaise, 45_000);
  assert.deepEqual(stats.playedWith, [{ playerId: ids.b, matches: 1, wins: 1, losses: 0 }]);
  assert.deepEqual(stats.playedAgainst, [
    { playerId: ids.c, matches: 1, wins: 1, losses: 0 },
    { playerId: ids.d, matches: 1, wins: 1, losses: 0 },
  ]);
});

test("win-rate leaderboard waits for the minimum match count", () => {
  const leaderboard = getLeaderboards([ids.a, ids.c], [makeMatch(1, "A"), makeMatch(2, "B")], [], [], 3);

  assert.equal(leaderboard.bestWinPercentage, null);
  assert.equal(leaderboard.mostWins?.playerId, ids.a);
});

test("abandoned and in-progress matches do not count as played losses", () => {
  const completed = makeMatch(1, "A");
  const nonResults: MatchRecord[] = [
    { ...makeMatch(2, "A"), winningTeam: null, status: "abandoned" },
    { ...makeMatch(3, "A"), winningTeam: null, status: "in_progress" },
  ];
  const stats = calculatePlayerStatistics(ids.c, [completed, ...nonResults], []);

  assert.equal(stats.matchesPlayed, 1);
  assert.equal(stats.wins, 0);
  assert.equal(stats.losses, 1);
  assert.equal(stats.winPercentage, 0);
});

test("session MVP requires at least 3 completed matches and returns shared MVPs on ties", () => {
  const twoMatches = [makeMatch(1, "A"), makeMatch(2, "A")];
  const insufficient = calculateSessionMvp([ids.a, ids.b, ids.c, ids.d], twoMatches, (id) => id);
  assert.equal(insufficient.winners.length, 0);
  assert.match(insufficient.explanation, /insufficient matches/i);

  // Across 3 matches, Team A (a & b) wins all 3 -> both tie at 100.0 MVP score.
  const threeMatches = [makeMatch(1, "A"), makeMatch(2, "A"), makeMatch(3, "A")];
  const mvp = calculateSessionMvp([ids.a, ids.b, ids.c, ids.d], threeMatches, (id) => id);
  assert.equal(mvp.winners.length, 2);
  assert.deepEqual(mvp.winners.map((w) => w.playerId), [ids.a, ids.b]);
  assert.equal(mvp.winners[0].mvpScore, 100);
});

test("session MVP weights 50% win rate, 30% wins, and 20% consistency and excludes abandoned matches", () => {
  // Player a wins 3 of 4 matches (75% win rate); match 5 is abandoned so must be ignored.
  const m1 = makeMatch(1, "A"); // a,b win
  const m2 = makeMatch(2, "A"); // a,b win
  const m3 = makeMatch(3, "A"); // a,b win
  const m4 = makeMatch(4, "B"); // c,d win
  const m5Abandoned: MatchRecord = { ...makeMatch(5, "A"), winningTeam: null, status: "abandoned" };

  const mvp = calculateSessionMvp([ids.a, ids.b, ids.c, ids.d], [m1, m2, m3, m4, m5Abandoned], (id) => id);
  assert.equal(mvp.maxMatchesPlayed, 4);
  assert.equal(mvp.winners.length, 2);
  // Win rate 75 * 0.5 = 37.5; wins 3/3 * 30 = 30; consistency 4/4 * 20 = 20 -> 87.5.
  assert.equal(mvp.winners[0].mvpScore, 87.5);
  assert.equal(mvp.winners[0].matchesPlayed, 4);
});
test("head-to-head counts only matches where the two players are opponents", () => {
  const matches = [makeMatch(1, "A"), makeMatch(2, "B"), makeMatch(3, "A")];
  // a and c are always on opposite teams; a and b are partners.
  const h2h = getHeadToHead(matches, ids.a, ids.c);
  assert.equal(h2h.matches, 3);
  assert.equal(h2h.winsA, 2);
  assert.equal(h2h.winsB, 1);
  assert.equal(h2h.netBettingAPaise, 5_000);
  assert.deepEqual(h2h.lastFiveA, ["W", "L", "W"]);

  const partners = getHeadToHead(matches, ids.a, ids.b);
  assert.equal(partners.matches, 0);
});

test("recent form returns the last results oldest first", () => {
  const matches = [1, 2, 3, 4, 5, 6].map((n) => makeMatch(n, n % 2 === 0 ? "B" : "A"));
  // a is on team A: wins on odd numbers.
  assert.deepEqual(getRecentForm(matches, ids.a), ["L", "W", "L", "W", "L"]);
  assert.deepEqual(getRecentForm(matches, ids.a, 2), ["W", "L"]); // matches 5 and 6
  assert.deepEqual(getRecentForm(matches, "unknown"), []);
});
