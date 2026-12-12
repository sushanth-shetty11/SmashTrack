import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDefaultSessionName,
  canDeleteSession,
  generateSummaryCode,
  parseRupeesToPaise,
  sessionSchema,
  shiftEndTimePreservingDuration,
  splitCourtCost,
} from "./finance";

test("splits ₹600 equally across six attending players", () => {
  const players = ["a", "b", "c", "d", "e", "f"];
  const shares = splitCourtCost(60_000, players);

  assert.deepEqual(Object.values(shares), [10_000, 10_000, 10_000, 10_000, 10_000, 10_000]);
  assert.equal(Object.values(shares).reduce((sum, share) => sum + share, 0), 60_000);
});

test("distributes leftover paise deterministically without changing the total", () => {
  const shares = splitCourtCost(1_000, ["a", "b", "c"]);

  assert.deepEqual(shares, { a: 334, b: 333, c: 333 });
  assert.equal(Object.values(shares).reduce((sum, share) => sum + share, 0), 1_000);
});

test("rejects an empty or duplicate attendance list", () => {
  assert.throws(() => splitCourtCost(600, []), RangeError);
  assert.throws(() => splitCourtCost(600, ["a", "a"]), RangeError);
});

test("parses rupees to exact integer paise", () => {
  assert.equal(parseRupeesToPaise("600"), 60_000);
  assert.equal(parseRupeesToPaise("50.5"), 5_050);
  assert.equal(parseRupeesToPaise("0.01"), 1);
  assert.equal(parseRupeesToPaise("-1"), null);
  assert.equal(parseRupeesToPaise("1.001"), null);
});

test("legacy sessions receive workflow defaults without losing attendance", () => {
  const session = sessionSchema.parse({
    id: "00000000-0000-4000-8000-000000000001",
    name: "Sunday Badminton",
    sessionDate: "2026-12-06",
    startTime: "10:00",
    endTime: "12:00",
    courtCostPaise: 60_000,
    bookedByPlayerId: "00000000-0000-4000-8000-000000000002",
    defaultBetPaise: 5_000,
    status: "scheduled",
    playerIds: ["00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003"],
    courtPayments: [],
    createdAt: "2026-12-06T09:00:00.000Z",
  });

  assert.deepEqual(session.playerIds, [
    "00000000-0000-4000-8000-000000000002",
    "00000000-0000-4000-8000-000000000003",
  ]);
  assert.equal(session.playersConfirmed, false);
  assert.equal(session.workflowStep, "players");
  assert.deepEqual(session.draftTeamAPlayerIds, []);
});

test("only scheduled or cancelled sessions without match/payment history can be deleted", () => {
  const session = sessionSchema.parse({
    id: "00000000-0000-4000-8000-000000000011",
    name: "Sunday Badminton",
    sessionDate: "2026-12-06",
    startTime: "10:00",
    endTime: "12:00",
    courtCostPaise: 60_000,
    bookedByPlayerId: "00000000-0000-4000-8000-000000000012",
    defaultBetPaise: 5_000,
    status: "scheduled",
    playerIds: ["00000000-0000-4000-8000-000000000012"],
    courtPayments: [],
    createdAt: "2026-12-06T09:00:00.000Z",
  });

  assert.equal(canDeleteSession(session, 0), true);
  assert.equal(canDeleteSession({ ...session, status: "cancelled" }, 0), true);
  assert.equal(canDeleteSession({ ...session, status: "active" }, 0), false);
  assert.equal(canDeleteSession({ ...session, status: "completed" }, 0), false);
  assert.equal(canDeleteSession(session, 1), false);
  assert.equal(canDeleteSession({
    ...session,
    courtPayments: [{
      id: "00000000-0000-4000-8000-000000000013",
      fromPlayerId: "00000000-0000-4000-8000-000000000014",
      toPlayerId: session.bookedByPlayerId,
      amountPaise: 1,
      createdAt: "2026-12-06T09:00:00.000Z",
    }],
  }, 0), false);
});

test("generates unambiguous 8-character uppercase summary codes", () => {
  const code = generateSummaryCode();
  assert.equal(code.length, 8);
  assert.match(code, /^[A-Z0-9]{8}$/);
});

test("matches UUID sort order regardless of input order when splitting Rs 500 across 7 players", () => {
  const uuidsAscending = [
    "00000000-0000-4000-8000-000000000001",
    "00000000-0000-4000-8000-000000000002",
    "00000000-0000-4000-8000-000000000003",
    "00000000-0000-4000-8000-000000000004",
    "00000000-0000-4000-8000-000000000005",
    "00000000-0000-4000-8000-000000000006",
    "00000000-0000-4000-8000-000000000007",
  ];
  const reversed = [...uuidsAscending].reverse();

  const sharesA = splitCourtCost(50_000, uuidsAscending);
  const sharesB = splitCourtCost(50_000, reversed);

  assert.deepEqual(sharesA, sharesB);
  assert.equal(sharesA[uuidsAscending[6]], 7142);
  for (const id of uuidsAscending.slice(0, 6)) {
    assert.equal(sharesA[id], 7143);
  }
  assert.equal(Object.values(sharesA).reduce((sum, share) => sum + share, 0), 50_000);
});

test("builds time-of-day default session name and preserves duration on start time shift", () => {
  assert.match(buildDefaultSessionName("2026-12-12", "08:30"), /Morning 8:30 AM$/);
  assert.match(buildDefaultSessionName("2026-12-12", "14:15"), /Afternoon 2:15 PM$/);
  assert.match(buildDefaultSessionName("2026-12-12", "19:00"), /Evening 7:00 PM$/);
  assert.equal(shiftEndTimePreservingDuration("19:00", "21:00", "17:30"), "19:30");
  assert.equal(shiftEndTimePreservingDuration("22:00", "23:00", "23:30"), "23:59");
});