import assert from "node:assert/strict";
import test from "node:test";
import { calculatePlayerStatistics, getLeaderboards } from "./statistics";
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