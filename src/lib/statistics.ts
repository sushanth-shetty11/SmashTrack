import { splitCourtCost, type BadmintonSession } from "@/lib/finance";
import { calculateBettingTransactions, type MatchRecord } from "@/lib/matches";
import { getBettingBalances, type BettingPayment } from "@/lib/settlement";

export type PlayerStatistics = {
  matchesPlayed: number;
  wins: number;
  losses: number;
  winPercentage: number;
  bettingWonPaise: number;
  bettingLostPaise: number;
  netBettingPaise: number;
  courtBalancePaise: number;
};

export function calculatePlayerStatistics(
  playerId: string,
  matches: MatchRecord[],
  sessions: BadmintonSession[],
  bettingPayments: BettingPayment[] = [],
): PlayerStatistics {
  const playerMatches = matches.filter((match) =>
    match.status === "completed"
    && [...match.teamAPlayerIds, ...match.teamBPlayerIds].includes(playerId));
  const wins = playerMatches.filter((match) =>
    (match.winningTeam === "A" && match.teamAPlayerIds.includes(playerId))
    || (match.winningTeam === "B" && match.teamBPlayerIds.includes(playerId))).length;
  const transactions = matches.flatMap((match) => calculateBettingTransactions(match));
  const bettingWonPaise = transactions
    .filter((transaction) => transaction.toPlayerId === playerId)
    .reduce((sum, transaction) => sum + transaction.amountPaise, 0);
  const bettingLostPaise = transactions
    .filter((transaction) => transaction.fromPlayerId === playerId)
    .reduce((sum, transaction) => sum + transaction.amountPaise, 0);

  const courtBalancePaise = sessions.reduce((balance, session) => {
    if (session.status === "cancelled" || !session.playerIds.includes(playerId)) return balance;
    const shares = splitCourtCost(session.courtCostPaise, session.playerIds);
    if (session.bookedByPlayerId === playerId) {
      const expected = session.playerIds
        .filter((attendeeId) => attendeeId !== playerId)
        .reduce((sum, attendeeId) => sum + (shares[attendeeId] ?? 0), 0);
      const received = session.courtPayments
        .filter((payment) => payment.toPlayerId === playerId)
        .reduce((sum, payment) => sum + payment.amountPaise, 0);
      return balance + expected - received;
    }
    const paid = session.courtPayments
      .filter((payment) => payment.fromPlayerId === playerId)
      .reduce((sum, payment) => sum + payment.amountPaise, 0);
    return balance - Math.max(0, (shares[playerId] ?? 0) - paid);
  }, 0);

  return {
    matchesPlayed: playerMatches.length,
    wins,
    losses: playerMatches.length - wins,
    winPercentage: playerMatches.length === 0 ? 0 : (wins / playerMatches.length) * 100,
    bettingWonPaise,
    bettingLostPaise,
    netBettingPaise: getBettingBalances(matches, bettingPayments).get(playerId) ?? 0,
    courtBalancePaise,
  };
}

export function getLeaderboards(
  playerIds: string[],
  matches: MatchRecord[],
  sessions: BadmintonSession[],
  bettingPayments: BettingPayment[] = [],
  minimumMatches = 3,
) {
  const rows = playerIds.map((playerId) => ({
    playerId,
    ...calculatePlayerStatistics(playerId, matches, sessions, bettingPayments),
  }));
  return {
    mostWins: [...rows].filter((row) => row.wins > 0)
      .sort((a, b) => b.wins - a.wins || b.winPercentage - a.winPercentage)[0] ?? null,
    bestWinPercentage: [...rows].filter((row) => row.matchesPlayed >= minimumMatches)
      .sort((a, b) => b.winPercentage - a.winPercentage || b.wins - a.wins)[0] ?? null,
  };
}
