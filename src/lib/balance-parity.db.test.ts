/**
 * Proves the TypeScript balance logic (used for instant, offline-friendly UI updates) agrees with the
 * server's `get_player_balances`. Needs the local Supabase stack: run `supabase start`, then `pnpm test:parity`.
 * Skips itself when no local Supabase is configured, and refuses to run against a hosted project.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";
import type { BadmintonSession } from "./finance";
import type { MatchRecord } from "./matches";
import { getBettingBalances, getCombinedBalances, type BettingPayment } from "./settlement";

loadEnvConfig(process.cwd());
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const isLocal = Boolean(url && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url));

// Fresh ids every run so reruns never collide with rows left in the local database.
const P = { a: randomUUID(), b: randomUUID(), c: randomUUID(), d: randomUUID() };
const SESSION = randomUUID();
const SETTLEMENT_ID = randomUUID();

type Fixture = { id: string; team: [string[], string[]]; stakes: Array<[string, string, number]>; winner: "A" | "B"; number: number };
const FIXTURES: Fixture[] = [
  { id: randomUUID(), number: 1, team: [[P.a, P.b], [P.c, P.d]], stakes: [[P.a, P.c, 5000], [P.b, P.d, 5000]], winner: "A" },
  { id: randomUUID(), number: 2, team: [[P.b], [P.c]], stakes: [[P.b, P.c, 3000]], winner: "B" },
  { id: randomUUID(), number: 3, team: [[P.a, P.c], [P.b, P.d]], stakes: [[P.a, P.b, 2500], [P.c, P.d, 2500]], winner: "B" },
];
const COURT_COST = 40_001; // odd on purpose: the remainder paise must land on the same players in SQL and TS

const pairIds = new Map<string, string>();
function pairId(f: Fixture, index: number): string {
  const k = `${f.number}:${index}`;
  if (!pairIds.has(k)) pairIds.set(k, randomUUID());
  return pairIds.get(k)!;
}

function toMatch(f: Fixture): MatchRecord {
  return {
    id: f.id,
    sessionId: SESSION,
    matchNumber: f.number,
    teamAPlayerIds: f.team[0],
    teamBPlayerIds: f.team[1],
    bettingPairs: f.stakes.map(([playerAId, playerBId, amountPaise], index) => ({ id: pairId(f, index), playerAId, playerBId, amountPaise })),
    winningTeam: f.winner,
    status: "completed",
    createdAt: "2026-12-12T12:00:00.000Z",
  } as unknown as MatchRecord;
}

function asMap(rows: Array<{ player_id: string; balance_paise: number }>): Map<string, number> {
  return new Map(rows.filter((row) => Number(row.balance_paise) !== 0).map((row) => [row.player_id, Number(row.balance_paise)]));
}

function nonZero(map: Map<string, number>): Map<string, number> {
  return new Map([...map].filter(([, value]) => value !== 0));
}

test("TypeScript balances match get_player_balances on a seeded group", { skip: !isLocal && "needs a local Supabase" }, async () => {
  const client = createClient(url!, key!, { auth: { persistSession: false } });
  const email = `parity-${Date.now()}@example.test`;
  const signUp = await client.auth.signUp({ email, password: `Parity-${Date.now()}-Aa1` });
  assert.ifError(signUp.error);

  const workspace = await client.rpc("ensure_user_workspace", {});
  assert.ifError(workspace.error);
  const groupId = (workspace.data as Array<{ id: string }>)[0].id;

  const insert = async (table: string, rows: object[]) => {
    const { error } = await (client.from(table as "players") as unknown as { insert: (r: object[]) => Promise<{ error: Error | null }> }).insert(rows);
    assert.ifError(error);
  };

  await insert("players", [["a", "Amar"], ["b", "Bala"], ["c", "Chen"], ["d", "Dev"]].map(([k, name]) => ({ id: P[k as keyof typeof P], group_id: groupId, name })));
  await insert("sessions", [{
    id: SESSION, group_id: groupId, name: "Parity", session_date: "2026-12-12", start_time: "18:00", end_time: "19:00",
    court_cost_paise: COURT_COST, booked_by_player_id: P.a, default_bet_paise: 5000, status: "active", players_confirmed: true,
  }]);
  await insert("session_players", [P.b, P.c, P.d].map((playerId) => ({ group_id: groupId, session_id: SESSION, player_id: playerId })));

  for (const fixture of FIXTURES) {
    const { error } = await client.rpc("save_match_result", {
      p_group_id: groupId, p_match_id: fixture.id, p_session_id: SESSION, p_match_number: fixture.number,
      p_team_a: fixture.team[0], p_team_b: fixture.team[1],
      p_betting_pairs: fixture.stakes.map(([a, b, amount], index) => ({ id: pairId(fixture, index), player_a_id: a, player_b_id: b, amount_paise: amount })),
      p_status: "completed", p_winning_team: fixture.winner,
    });
    assert.ifError(error);
  }
  await insert("court_payments", [{ group_id: groupId, session_id: SESSION, from_player_id: P.d, to_player_id: P.a, amount_paise: 5000 }]);

  const matches = FIXTURES.map(toMatch);
  const session = {
    id: SESSION, status: "active", courtCostPaise: COURT_COST, bookedByPlayerId: P.a,
    playerIds: [P.a, P.b, P.c, P.d],
    courtPayments: [{ id: "c0", fromPlayerId: P.d, toPlayerId: P.a, amountPaise: 5000, createdAt: "2026-12-12T12:00:00.000Z" }],
  } as unknown as BadmintonSession;

  const balances = async (sessionId: string | null, type: "betting" | "combined") => {
    const { data, error } = await client.rpc("get_player_balances", { p_group_id: groupId, p_session_id: sessionId as string, p_type: type });
    assert.ifError(error);
    return asMap(data as Array<{ player_id: string; balance_paise: number }>);
  };

  // Before any settlement is recorded.
  assert.deepEqual(await balances(SESSION, "betting"), nonZero(getBettingBalances(matches)), "session betting balances");
  assert.deepEqual(await balances(null, "betting"), nonZero(getBettingBalances(matches)), "group betting balances");
  assert.deepEqual(await balances(SESSION, "combined"), nonZero(getCombinedBalances([session], matches)), "session combined balances");

  // After recording a settlement (group-wide checks include recorded payments).
  const betting = getBettingBalances(matches);
  const debtor = [...betting].find(([, value]) => value < 0);
  const creditor = [...betting].find(([, value]) => value > 0);
  assert.ok(debtor && creditor, "fixture should leave someone owing money");
  const amount = Math.min(-debtor[1], creditor[1], 1500);
  const { error: settleError } = await client.rpc("create_settlement", {
    p_group_id: groupId, p_id: SETTLEMENT_ID, p_session_id: null as unknown as string,
    p_from: debtor[0], p_to: creditor[0], p_amount: amount, p_type: "betting",
  });
  assert.ifError(settleError);
  const payments: BettingPayment[] = [{
    id: SETTLEMENT_ID, fromPlayerId: debtor[0], toPlayerId: creditor[0],
    amountPaise: amount, settlementType: "betting", createdAt: "2026-12-12T13:00:00.000Z",
  }];
  assert.deepEqual(await balances(null, "betting"), nonZero(getBettingBalances(matches, payments)), "betting balances after a settlement");
  assert.deepEqual(await balances(null, "combined"), nonZero(getCombinedBalances([session], matches, payments)), "combined balances after a settlement");
});
