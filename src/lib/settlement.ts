import { z } from "zod";
import { splitCourtCost, type BadmintonSession } from "@/lib/finance";
import { calculateBettingTransactions, type MatchRecord } from "@/lib/matches";

const bettingPaymentSchema = z.object({
  id: z.string().uuid(),
  fromPlayerId: z.string().uuid(),
  toPlayerId: z.string().uuid(),
  amountPaise: z.number().int().positive(),
  createdAt: z.string().datetime(),
}).refine((payment) => payment.fromPlayerId !== payment.toPlayerId, {
  message: "A player cannot pay themselves.",
});

export const bettingPaymentsSchema = z.array(bettingPaymentSchema);
export type BettingPayment = z.infer<typeof bettingPaymentSchema>;
export type SuggestedPayment = { fromPlayerId: string; toPlayerId: string; amountPaise: number };

export function getCourtObligations(sessions: BadmintonSession[]): SuggestedPayment[] {
  return sessions.flatMap((session) => {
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
  const entries = [...balances.entries()]
    .filter(([, amount]) => amount !== 0)
    .map(([playerId, amount]) => ({ playerId, amountPaise: amount }));
  if (entries.length < 2) return [];

  let best: SuggestedPayment[] | null = null;
  const transfers: SuggestedPayment[] = [];

  function search(startIndex: number) {
    let first = startIndex;
    while (first < entries.length && entries[first].amountPaise === 0) first += 1;
    if (first === entries.length) {
      if (best === null || transfers.length < best.length) best = [...transfers];
      return;
    }
    if (best && transfers.length >= best.length) return;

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

      if (previousFirst + previousSecond === 0) break;
    }
  }

  search(0);
  return best ?? [];
}

export function getNetBettingSuggestions(matches: MatchRecord[], payments: BettingPayment[] = []) {
  return minimizeTransfers(getBettingBalances(matches, payments));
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
