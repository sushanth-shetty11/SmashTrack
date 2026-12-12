import { z } from "zod";
import { splitCourtCost, type BadmintonSession } from "@/lib/finance";
import { calculateBettingTransactions, type MatchRecord } from "@/lib/matches";

const bettingPaymentSchema = z.object({
  id: z.string().uuid(),
  fromPlayerId: z.string().uuid(),
  toPlayerId: z.string().uuid(),
  amountPaise: z.number().int().positive(),
  settlementType: z.enum(["betting", "combined"]).optional(),
  createdAt: z.string().datetime({ offset: true }),
}).refine((payment) => payment.fromPlayerId !== payment.toPlayerId, {
  message: "A player cannot pay themselves.",
});

export const bettingPaymentsSchema = z.array(bettingPaymentSchema);
export type BettingPayment = z.infer<typeof bettingPaymentSchema>;
export type SuggestedPayment = { fromPlayerId: string; toPlayerId: string; amountPaise: number };

export function getCourtObligations(sessions: BadmintonSession[]): SuggestedPayment[] {
  return sessions.flatMap((session) => {
    if (session.status === "cancelled") return [];
    const shares = splitCourtCost(session.courtCostPaise, session.playerIds);
    return session.playerIds
      .filter((playerId) => playerId !== session.bookedByPlayerId)
      .map((playerId) => {
        const alreadyPaid = session.courtPayments
          .filter((payment) => payment.fromPlayerId === playerId)
          .reduce((sum, payment) => sum + payment.amountPaise, 0);
        return {
          fromPlayerId: playerId,
          toPlayerId: session.bookedByPlayerId,
          amountPaise: Math.max(0, (shares[playerId] ?? 0) - alreadyPaid),
        };
      })
      .filter((payment) => payment.amountPaise > 0);
  });
}

export function getBettingBalances(matches: MatchRecord[], payments: BettingPayment[] = []): Map<string, number> {
  const balances = new Map<string, number>();
  for (const match of matches) {
    for (const transaction of calculateBettingTransactions(match)) {
      balances.set(transaction.fromPlayerId, (balances.get(transaction.fromPlayerId) ?? 0) - transaction.amountPaise);
      balances.set(transaction.toPlayerId, (balances.get(transaction.toPlayerId) ?? 0) + transaction.amountPaise);
    }
  }
  for (const payment of payments) {
    if (payment.settlementType === "combined") continue;
    balances.set(payment.fromPlayerId, (balances.get(payment.fromPlayerId) ?? 0) + payment.amountPaise);
    balances.set(payment.toPlayerId, (balances.get(payment.toPlayerId) ?? 0) - payment.amountPaise);
  }
  return balances;
}

/**
 * Compute combined net balances across completed matches and unpaid court shares
 * (applying betting settlements and combined settlements).
 */
export function getCombinedBalances(
  sessions: BadmintonSession[],
  matches: MatchRecord[],
  payments: BettingPayment[] = [],
): Map<string, number> {
  const balances = getBettingBalances(matches, payments);
  for (const obligation of getCourtObligations(sessions)) {
    balances.set(
      obligation.fromPlayerId,
      (balances.get(obligation.fromPlayerId) ?? 0) - obligation.amountPaise,
    );
    balances.set(
      obligation.toPlayerId,
      (balances.get(obligation.toPlayerId) ?? 0) + obligation.amountPaise,
    );
  }
  for (const payment of payments) {
    if (payment.settlementType !== "combined") continue;
    balances.set(payment.fromPlayerId, (balances.get(payment.fromPlayerId) ?? 0) + payment.amountPaise);
    balances.set(payment.toPlayerId, (balances.get(payment.toPlayerId) ?? 0) - payment.amountPaise);
  }
  return balances;
}

export function getBalances(transactions: SuggestedPayment[]): Map<string, number> {
  const balances = new Map<string, number>();
  for (const transaction of transactions) {
    if (!Number.isSafeInteger(transaction.amountPaise) || transaction.amountPaise < 0) {
      throw new RangeError("Settlement amounts must be non-negative integer paise.");
    }
    balances.set(transaction.fromPlayerId, (balances.get(transaction.fromPlayerId) ?? 0) - transaction.amountPaise);
    balances.set(transaction.toPlayerId, (balances.get(transaction.toPlayerId) ?? 0) + transaction.amountPaise);
  }
  return balances;
}

export function minimizeTransfers(balances: Map<string, number>): SuggestedPayment[] {
  // Sort by player id so the result never depends on Map insertion order (stable across refreshes).
  const entries = [...balances.entries()]
    .filter(([, amount]) => amount !== 0)
    .map(([playerId, amount]) => ({ playerId, amountPaise: amount }))
    .sort((a, b) => (a.playerId < b.playerId ? -1 : a.playerId > b.playerId ? 1 : 0));
  if (entries.length < 2) return [];

  // Deterministic greedy baseline guarantees fast completion and an upper bound for search.
  const greedyTransfers: SuggestedPayment[] = [];
  const debtors = entries.filter((entry) => entry.amountPaise < 0).map((entry) => ({
    playerId: entry.playerId,
    amountPaise: -entry.amountPaise,
  })).sort((a, b) => b.amountPaise - a.amountPaise);
  const creditors = entries.filter((entry) => entry.amountPaise > 0).map((entry) => ({
    playerId: entry.playerId,
    amountPaise: entry.amountPaise,
  })).sort((a, b) => b.amountPaise - a.amountPaise);

  let dIndex = 0;
  let cIndex = 0;
  while (dIndex < debtors.length && cIndex < creditors.length) {
    const debtor = debtors[dIndex];
    const creditor = creditors[cIndex];
    const amountPaise = Math.min(debtor.amountPaise, creditor.amountPaise);
    greedyTransfers.push({
      fromPlayerId: debtor.playerId,
      toPlayerId: creditor.playerId,
      amountPaise,
    });
    debtor.amountPaise -= amountPaise;
    creditor.amountPaise -= amountPaise;
    if (debtor.amountPaise === 0) dIndex += 1;
    if (creditor.amountPaise === 0) cIndex += 1;
  }

  // Exact backtracking is fast for typical groups, bounded so large groups never stall the UI.
  let best: SuggestedPayment[] = greedyTransfers;
  const transfers: SuggestedPayment[] = [];
  let steps = 0;
  const maxSteps = 4000;

  function search(startIndex: number) {
    if (steps >= maxSteps) return;
    steps += 1;
    let first = startIndex;
    while (first < entries.length && entries[first].amountPaise === 0) first += 1;
    if (first === entries.length) {
      if (transfers.length < best.length) best = [...transfers];
      return;
    }
    if (transfers.length >= best.length - 1) return;

    const firstAmount = entries[first].amountPaise;
    const triedAmounts = new Set<number>();
    for (let second = first + 1; second < entries.length; second += 1) {
      const secondAmount = entries[second].amountPaise;
      if (secondAmount === 0 || Math.sign(firstAmount) === Math.sign(secondAmount) || triedAmounts.has(secondAmount)) continue;
      triedAmounts.add(secondAmount);

      const amountPaise = Math.min(Math.abs(firstAmount), Math.abs(secondAmount));
      const payment = firstAmount < 0
        ? { fromPlayerId: entries[first].playerId, toPlayerId: entries[second].playerId, amountPaise }
        : { fromPlayerId: entries[second].playerId, toPlayerId: entries[first].playerId, amountPaise };
      const previousFirst = entries[first].amountPaise;
      const previousSecond = entries[second].amountPaise;
      entries[first].amountPaise += firstAmount < 0 ? amountPaise : -amountPaise;
      entries[second].amountPaise += secondAmount < 0 ? amountPaise : -amountPaise;
      transfers.push(payment);
      search(first);
      transfers.pop();
      entries[first].amountPaise = previousFirst;
      entries[second].amountPaise = previousSecond;

      if (previousFirst + previousSecond === 0 || steps >= maxSteps) break;
    }
  }

  search(0);
  return best;
}

export function getNetBettingSuggestions(matches: MatchRecord[], payments: BettingPayment[] = []) {
  return minimizeTransfers(getBettingBalances(matches, payments));
}

export function getCombinedSuggestions(
  sessions: BadmintonSession[],
  matches: MatchRecord[],
  payments: BettingPayment[] = [],
) {
  return minimizeTransfers(getCombinedBalances(sessions, matches, payments));
}

export function getCourtSuggestions(sessions: BadmintonSession[]) {
  return minimizeTransfers(getBalances(getCourtObligations(sessions)));
}

/** Sum court payments recorded from a specific attendee within one session. */
export function getCourtPaidByPlayer(session: BadmintonSession, playerId: string): number {
  return session.courtPayments
    .filter((payment) => payment.fromPlayerId === playerId)
    .reduce((sum, payment) => sum + payment.amountPaise, 0);
}

/** Compute total unpaid court reimbursements across the given sessions. */
export function getCourtOutstandingPaise(sessions: BadmintonSession[]): number {
  return getCourtObligations(sessions).reduce((sum, item) => sum + item.amountPaise, 0);
}

/** Compute total unpaid match betting balances across all negative player balances. */
export function getBettingOutstandingPaise(balances: Map<string, number>): number {
  return [...balances.values()]
    .filter((balance) => balance < 0)
    .reduce((sum, balance) => sum + Math.abs(balance), 0);
}

/**
 * Determine which betting settlements remain valid after deleting a session and its matches.
 * Removes settlements recorded between the session's betting participants since the session
 * was created, plus any settlement involving those players that would over-settle remaining matches.
 */
export function filterSettlementsAfterSessionDeletion(
  remainingMatches: readonly MatchRecord[],
  settlements: readonly BettingPayment[],
  deletedSession: Pick<BadmintonSession, "id" | "createdAt">,
  deletedSessionMatches: readonly MatchRecord[],
): { remainingPayments: BettingPayment[]; removedSettlementIds: string[] } {
  const txPlayerIds = new Set<string>();
  for (const match of deletedSessionMatches) {
    if (match.status !== "completed") continue;
    for (const tx of calculateBettingTransactions(match)) {
      txPlayerIds.add(tx.fromPlayerId);
      txPlayerIds.add(tx.toPlayerId);
    }
    for (const playerId of [...match.teamAPlayerIds, ...match.teamBPlayerIds]) {
      txPlayerIds.add(playerId);
    }
  }

  if (txPlayerIds.size === 0) {
    return { remainingPayments: [...settlements], removedSettlementIds: [] };
  }

  const remainingBalances = getBettingBalances([...remainingMatches], []);
  const sessionCreatedMs = Date.parse(deletedSession.createdAt);
  const orderedSettlements = [...settlements].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const remainingPayments: BettingPayment[] = [];
  const removedSettlementIds: string[] = [];

  for (const payment of orderedSettlements) {
    const fromBalance = remainingBalances.get(payment.fromPlayerId) ?? 0;
    const toBalance = remainingBalances.get(payment.toPlayerId) ?? 0;
    const paymentMs = Date.parse(payment.createdAt);
    const createdAtOrAfterSession = Number.isFinite(sessionCreatedMs) && Number.isFinite(paymentMs)
      ? paymentMs >= sessionCreatedMs
      : payment.createdAt >= deletedSession.createdAt;
    const bothInSession = txPlayerIds.has(payment.fromPlayerId) && txPlayerIds.has(payment.toPlayerId);
    const eitherInSession = txPlayerIds.has(payment.fromPlayerId) || txPlayerIds.has(payment.toPlayerId);
    const overSettles = fromBalance >= 0
      || toBalance <= 0
      || payment.amountPaise > Math.min(-fromBalance, toBalance);

    if ((createdAtOrAfterSession && bothInSession) || (eitherInSession && overSettles)) {
      removedSettlementIds.push(payment.id);
    } else {
      remainingPayments.push(payment);
      remainingBalances.set(payment.fromPlayerId, fromBalance + payment.amountPaise);
      remainingBalances.set(payment.toPlayerId, toBalance - payment.amountPaise);
    }
  }

  return { remainingPayments, removedSettlementIds };
}

/**
 * Attribute group-level betting/combined settlement payments chronologically to individual
 * sessions so the Settlement screen can display clean per-session breakdowns and Paid states.
 */
export function partitionSettlementsBySession(
  sessions: readonly BadmintonSession[],
  matches: readonly MatchRecord[],
  payments: readonly BettingPayment[],
): {
  bySessionId: Map<string, BettingPayment[]>;
  unallocatedPayments: BettingPayment[];
} {
  const bySessionId = new Map<string, BettingPayment[]>();
  const orderedSessions = [...sessions]
    .filter((session) => session.status !== "cancelled")
    .sort((a, b) =>
      `${a.sessionDate}T${a.startTime}`.localeCompare(`${b.sessionDate}T${b.startTime}`)
      || a.createdAt.localeCompare(b.createdAt));

  const sessionState = orderedSessions.map((session) => {
    const sessionMatches = matches.filter((match) => match.sessionId === session.id);
    return {
      session,
      betting: getBettingBalances(sessionMatches, []),
      combined: getCombinedBalances([session], sessionMatches, []),
    };
  });

  const orderedPayments = [...payments].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const unallocatedPayments: BettingPayment[] = [];

  for (const payment of orderedPayments) {
    const isCombined = payment.settlementType === "combined";
    const pickSession = (requireCreatedAfter: boolean) => sessionState.find((state) => {
      if (requireCreatedAfter && payment.createdAt < state.session.createdAt) return false;
      const balances = isCombined ? state.combined : state.betting;
      const fromBal = balances.get(payment.fromPlayerId) ?? 0;
      const toBal = balances.get(payment.toPlayerId) ?? 0;
      return fromBal < 0 && toBal > 0;
    });

    const target = pickSession(true) ?? pickSession(false);
    if (!target) {
      unallocatedPayments.push(payment);
      continue;
    }

    const existing = bySessionId.get(target.session.id) ?? [];
    existing.push(payment);
    bySessionId.set(target.session.id, existing);

    const applyToMap = (map: Map<string, number>) => {
      map.set(payment.fromPlayerId, (map.get(payment.fromPlayerId) ?? 0) + payment.amountPaise);
      map.set(payment.toPlayerId, (map.get(payment.toPlayerId) ?? 0) - payment.amountPaise);
    };
    applyToMap(target.betting);
    applyToMap(target.combined);
  }

  return { bySessionId, unallocatedPayments };
}
