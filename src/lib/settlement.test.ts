import assert from "node:assert/strict";
import test from "node:test";
import { getBalances, getCourtObligations, minimizeTransfers } from "./settlement";

test("combines the five sample match transactions into two transfers", () => {
  const balances = getBalances([
    { fromPlayerId: "Prajwal", toPlayerId: "Sushanth", amountPaise: 5_000 },
    { fromPlayerId: "Nithin", toPlayerId: "Kiran", amountPaise: 5_000 },
    { fromPlayerId: "Sushanth", toPlayerId: "Kiran", amountPaise: 5_000 },
    { fromPlayerId: "Abel", toPlayerId: "Prajwal", amountPaise: 5_000 },
  ]);
  const payments = minimizeTransfers(balances);

  assert.equal(payments.length, 2);
  assert.deepEqual(payments.reduce((sum, payment) => sum + payment.amountPaise, 0), 10_000);
  assert.deepEqual(new Map(getBalances(payments)), new Map([
    ["Nithin", -5_000],
    ["Kiran", 10_000],
    ["Abel", -5_000],
  ]));
});

test("minimizes transfers when several players owe the same receiver", () => {
  const payments = minimizeTransfers(new Map([
    ["a", -2_000],
    ["b", -3_000],
    ["c", -5_000],
    ["receiver", 10_000],
  ]));

  assert.equal(payments.length, 3);
  assert.ok(payments.every((payment) => payment.toPlayerId === "receiver"));
  assert.equal(payments.reduce((sum, payment) => sum + payment.amountPaise, 0), 10_000);
});

test("returns no transfers when every balance is settled", () => {
  assert.deepEqual(minimizeTransfers(new Map([["a", 0], ["b", 0]])), []);
});

test("cancelled sessions generate zero court obligations", () => {
  const obligations = getCourtObligations([
    {
      id: "00000000-0000-4000-8000-000000000010",
      name: "Rainy day",
      sessionDate: "2026-12-09",
      startTime: "19:00",
      endTime: "21:00",
      courtCostPaise: 60_000,
      bookedByPlayerId: "p1",
      defaultBetPaise: 5_000,
      status: "cancelled",
      playerIds: ["p1", "p2", "p3", "p4"],
      playersConfirmed: true,
      workflowStep: "summary",
      draftTeamAPlayerIds: [],
      draftTeamBPlayerIds: [],
      draftBettingPairs: [],
      courtPayments: [],
      createdAt: "2026-12-09T10:00:00.000Z",
    },
  ]);
  assert.deepEqual(obligations, []);
});

test("bounded minimizeTransfers clears balances for large player sets", () => {
  const input = new Map<string, number>([
    ["p1", -5_000], ["p2", -7_500], ["p3", -3_000], ["p4", -4_500], ["p5", -2_000], ["p6", -6_000],
    ["p7", 4_000], ["p8", 8_000], ["p9", 5_500], ["p10", 3_500], ["p11", 4_000], ["p12", 3_000],
  ]);
  const transfers = minimizeTransfers(input);
  assert.ok(transfers.length > 0 && transfers.length <= 11);
  assert.deepEqual(getBalances(transfers), input);
});