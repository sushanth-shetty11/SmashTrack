import assert from "node:assert/strict";
import test from "node:test";
import { filterSettlementsAfterSessionDeletion, getBalances, getCombinedSuggestions, getCourtObligations, minimizeTransfers, partitionSettlementsBySession } from "./settlement";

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
  assert.equal(transfers.length > 0 && transfers.length <= 11, true);
  assert.deepEqual(getBalances(transfers), input);
});

test("filterSettlementsAfterSessionDeletion removes involved settlements and preserves prior unrelated ones", () => {
  const olderSessionMatch = {
    id: "00000000-0000-4000-8000-000000000101",
    sessionId: "00000000-0000-4000-8000-000000000201",
    matchNumber: 1,
    teamAPlayerIds: ["p1", "p2"] as [string, string],
    teamBPlayerIds: ["p3", "p4"] as [string, string],
    bettingPairs: [
      { id: "10000000-0000-4000-8000-000000000101", playerAId: "p1", playerBId: "p3", amountPaise: 5_000 },
      { id: "20000000-0000-4000-8000-000000000101", playerAId: "p2", playerBId: "p4", amountPaise: 5_000 },
    ] as [
      { id: string; playerAId: string; playerBId: string; amountPaise: number },
      { id: string; playerAId: string; playerBId: string; amountPaise: number },
    ],
    winningTeam: "A" as const,
    status: "completed" as const,
    createdAt: "2026-12-08T10:00:00.000Z",
    updatedAt: "2026-12-08T10:00:00.000Z",
  };
  const deletedSessionMatch = {
    id: "00000000-0000-4000-8000-000000000102",
    sessionId: "00000000-0000-4000-8000-000000000202",
    matchNumber: 1,
    teamAPlayerIds: ["p1", "p2"] as [string, string],
    teamBPlayerIds: ["p5", "p6"] as [string, string],
    bettingPairs: [
      { id: "10000000-0000-4000-8000-000000000102", playerAId: "p1", playerBId: "p5", amountPaise: 5_000 },
      { id: "20000000-0000-4000-8000-000000000102", playerAId: "p2", playerBId: "p6", amountPaise: 5_000 },
    ] as [
      { id: string; playerAId: string; playerBId: string; amountPaise: number },
      { id: string; playerAId: string; playerBId: string; amountPaise: number },
    ],
    winningTeam: "B" as const,
    status: "completed" as const,
    createdAt: "2026-12-10T10:00:00.000Z",
    updatedAt: "2026-12-10T10:00:00.000Z",
  };

  const olderSettlement = {
    id: "00000000-0000-4000-8000-000000000301",
    fromPlayerId: "p3",
    toPlayerId: "p1",
    amountPaise: 5_000,
    createdAt: "2026-12-08T12:00:00.000Z",
  };
  const deletedSessionSettlement = {
    id: "00000000-0000-4000-8000-000000000302",
    fromPlayerId: "p1",
    toPlayerId: "p5",
    amountPaise: 5_000,
    createdAt: "2026-12-10T12:00:00.000Z",
  };

  const result = filterSettlementsAfterSessionDeletion(
    [olderSessionMatch],
    [olderSettlement, deletedSessionSettlement],
    { id: "00000000-0000-4000-8000-000000000202", createdAt: "2026-12-10T09:00:00.000Z" },
    [deletedSessionMatch],
  );

  assert.deepEqual(result.removedSettlementIds, [deletedSessionSettlement.id]);
  assert.deepEqual(result.remainingPayments, [olderSettlement]);
});

test("combined suggestions merge betting balances with unpaid court shares cleanly", () => {
  const session = {
    id: "00000000-0000-4000-8000-000000000501",
    name: "Sunday Evening",
    sessionDate: "2026-12-12",
    startTime: "19:00",
    endTime: "21:00",
    courtCostPaise: 40_000,
    bookedByPlayerId: "p1",
    defaultBetPaise: 2_000,
    status: "completed" as const,
    playerIds: ["p1", "p2", "p3", "p4"],
    playersConfirmed: true,
    workflowStep: "summary" as const,
    draftTeamAPlayerIds: [],
    draftTeamBPlayerIds: [],
    draftBettingPairs: [],
    courtPayments: [],
    createdAt: "2026-12-12T10:00:00.000Z",
  };
  const match = {
    id: "00000000-0000-4000-8000-000000000601",
    sessionId: session.id,
    matchNumber: 1,
    teamAPlayerIds: ["p1", "p2"],
    teamBPlayerIds: ["p3", "p4"],
    bettingPairs: [
      { id: "10000000-0000-4000-8000-000000000601", playerAId: "p1", playerBId: "p3", amountPaise: 5_000 },
      { id: "20000000-0000-4000-8000-000000000601", playerAId: "p2", playerBId: "p4", amountPaise: 5_000 },
    ],
    winningTeam: "A" as const,
    status: "completed" as const,
    createdAt: "2026-12-12T10:15:00.000Z",
    updatedAt: "2026-12-12T10:15:00.000Z",
  };

  const combined = getCombinedSuggestions([session], [match], []);
  assert.deepEqual(
    combined.sort((a, b) => a.fromPlayerId.localeCompare(b.fromPlayerId)),
    [
      { fromPlayerId: "p2", toPlayerId: "p1", amountPaise: 5_000 },
      { fromPlayerId: "p3", toPlayerId: "p1", amountPaise: 15_000 },
      { fromPlayerId: "p4", toPlayerId: "p1", amountPaise: 15_000 },
    ],
  );
});

test("partitionSettlementsBySession groups session payouts cleanly without cross-session leakage", () => {
  const s1 = {
    id: "00000000-0000-4000-8000-000000000701",
    name: "Friday",
    sessionDate: "2026-12-11",
    startTime: "19:00",
    endTime: "21:00",
    courtCostPaise: 0,
    bookedByPlayerId: "p1",
    defaultBetPaise: 2_000,
    status: "completed" as const,
    playerIds: ["p1", "p2"],
    playersConfirmed: true,
    workflowStep: "summary" as const,
    draftTeamAPlayerIds: [],
    draftTeamBPlayerIds: [],
    draftBettingPairs: [],
    courtPayments: [],
    createdAt: "2026-12-11T10:00:00.000Z",
  };
  const s2 = {
    ...s1,
    id: "00000000-0000-4000-8000-000000000702",
    name: "Saturday",
    sessionDate: "2026-12-12",
    createdAt: "2026-12-12T10:00:00.000Z",
  };
  const m1 = {
    id: "00000000-0000-4000-8000-000000000801",
    sessionId: s1.id,
    matchNumber: 1,
    teamAPlayerIds: ["p1"],
    teamBPlayerIds: ["p2"],
    bettingPairs: [{ id: "10000000-0000-4000-8000-000000000801", playerAId: "p1", playerBId: "p2", amountPaise: 2_000 }],
    winningTeam: "A" as const,
    status: "completed" as const,
    createdAt: "2026-12-11T10:30:00.000Z",
    updatedAt: "2026-12-11T10:30:00.000Z",
  };
  const m2 = {
    id: "00000000-0000-4000-8000-000000000802",
    sessionId: s2.id,
    matchNumber: 1,
    teamAPlayerIds: ["p1"],
    teamBPlayerIds: ["p2"],
    bettingPairs: [{ id: "10000000-0000-4000-8000-000000000802", playerAId: "p1", playerBId: "p2", amountPaise: 5_000 }],
    winningTeam: "B" as const,
    status: "completed" as const,
    createdAt: "2026-12-12T10:30:00.000Z",
    updatedAt: "2026-12-12T10:30:00.000Z",
  };
  const payment = {
    id: "00000000-0000-4000-8000-000000000901",
    fromPlayerId: "p2",
    toPlayerId: "p1",
    amountPaise: 2_000,
    settlementType: "betting" as const,
    createdAt: "2026-12-11T12:00:00.000Z",
  };

  const partitioned = partitionSettlementsBySession([s1, s2], [m1, m2], [payment]);
  assert.deepEqual(partitioned.bySessionId.get(s1.id), [payment]);
  assert.equal(partitioned.bySessionId.get(s2.id), undefined);
  assert.deepEqual(partitioned.unallocatedPayments, []);
});
function seededBalances(seed: number, players: number): Map<string, number> {
  let state = seed;
  const next = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const balances = new Map<string, number>();
  let total = 0;
  for (let index = 0; index < players - 1; index += 1) {
    const amount = Math.round((next() - 0.5) * 20_000);
    balances.set(`player-${String(index).padStart(2, "0")}`, amount);
    total += amount;
  }
  balances.set(`player-${String(players - 1).padStart(2, "0")}`, -total);
  return balances;
}

test("minimizeTransfers settles every balance for larger groups", () => {
  for (const players of [10, 12, 14]) {
    for (let seed = 1; seed <= 5; seed += 1) {
      const balances = seededBalances(seed, players);
      const transfers = minimizeTransfers(balances);
      const remaining = new Map(balances);
      for (const transfer of transfers) {
        remaining.set(transfer.fromPlayerId, (remaining.get(transfer.fromPlayerId) ?? 0) + transfer.amountPaise);
        remaining.set(transfer.toPlayerId, (remaining.get(transfer.toPlayerId) ?? 0) - transfer.amountPaise);
      }
      for (const amount of remaining.values()) assert.equal(amount, 0);
      assert.ok(transfers.length <= players - 1);
    }
  }
});

test("minimizeTransfers is independent of map insertion order", () => {
  const balances = seededBalances(7, 12);
  const reversed = new Map([...balances.entries()].reverse());
  assert.deepEqual(minimizeTransfers(balances), minimizeTransfers(reversed));
});
