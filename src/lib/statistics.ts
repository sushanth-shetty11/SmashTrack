import { splitCourtCost, type BadmintonSession } from "@/lib/finance";
import { calculateBettingTransactions, type MatchRecord } from "@/lib/matches";
import { getBettingBalances, type BettingPayment } from "@/lib/settlement";

export type PlayerComboRecord = {
  playerId: string;
  matches: number;
  wins: number;
  losses: number;
};

export type PlayerStatistics = {
  matchesPlayed: number;
  wins: number;
  losses: number;
  winPercentage: number;
  bettingWonPaise: number;
  bettingLostPaise: number;
  netBettingPaise: number;
  courtBalancePaise: number;
  playedWith: PlayerComboRecord[];
  playedAgainst: PlayerComboRecord[];
};

export type SessionMvpEntry = {
  playerId: string;
  name: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  winPercentage: number;
  consistencyPercentage: number;
  mvpScore: number;
  eligible: boolean;
};

export type SessionMvpResult = {
  eligibleMinimumMatches: number;
  maxMatchesPlayed: number;
  winners: SessionMvpEntry[];
  leaderboard: SessionMvpEntry[];
  explanation: string;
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

  const partnerStats = new Map<string, { matches: number; wins: number; losses: number }>();
  const opponentStats = new Map<string, { matches: number; wins: number; losses: number }>();
  for (const match of playerMatches) {
    const isTeamA = match.teamAPlayerIds.includes(playerId);
    const isWin = (match.winningTeam === "A" && isTeamA) || (match.winningTeam === "B" && !isTeamA);
    const teammates = (isTeamA ? match.teamAPlayerIds : match.teamBPlayerIds).filter((id) => id !== playerId);
    const opponents = isTeamA ? match.teamBPlayerIds : match.teamAPlayerIds;

    for (const teammateId of teammates) {
      const entry = partnerStats.get(teammateId) ?? { matches: 0, wins: 0, losses: 0 };
      entry.matches += 1;
      if (isWin) entry.wins += 1;
      else entry.losses += 1;
      partnerStats.set(teammateId, entry);
    }

    for (const opponentId of opponents) {
      const entry = opponentStats.get(opponentId) ?? { matches: 0, wins: 0, losses: 0 };
      entry.matches += 1;
      if (isWin) entry.wins += 1;
      else entry.losses += 1;
      opponentStats.set(opponentId, entry);
    }
  }

  const toSortedCombos = (map: Map<string, { matches: number; wins: number; losses: number }>): PlayerComboRecord[] =>
    [...map.entries()]
      .map(([otherId, stat]) => ({ playerId: otherId, ...stat }))
      .sort((a, b) => b.matches - a.matches || b.wins - a.wins);

  return {
    matchesPlayed: playerMatches.length,
    wins,
    losses: playerMatches.length - wins,
    winPercentage: playerMatches.length === 0 ? 0 : (wins / playerMatches.length) * 100,
    bettingWonPaise,
    bettingLostPaise,
    netBettingPaise: getBettingBalances(matches, bettingPayments).get(playerId) ?? 0,
    courtBalancePaise,
    playedWith: toSortedCombos(partnerStats),
    playedAgainst: toSortedCombos(opponentStats),
  };
}

export function summarizeMatchBetting(matches: readonly MatchRecord[]) {
  const wonByPlayer = new Map<string, number>();
  const lostByPlayer = new Map<string, number>();
  const netBalances = new Map<string, number>();

  for (const match of matches) {
    for (const tx of calculateBettingTransactions(match)) {
      lostByPlayer.set(tx.fromPlayerId, (lostByPlayer.get(tx.fromPlayerId) ?? 0) + tx.amountPaise);
      wonByPlayer.set(tx.toPlayerId, (wonByPlayer.get(tx.toPlayerId) ?? 0) + tx.amountPaise);
      netBalances.set(tx.fromPlayerId, (netBalances.get(tx.fromPlayerId) ?? 0) - tx.amountPaise);
      netBalances.set(tx.toPlayerId, (netBalances.get(tx.toPlayerId) ?? 0) + tx.amountPaise);
    }
  }

  return { wonByPlayer, lostByPlayer, netBalances };
}

export function getLeaderboards(
  playerIds: string[],
  matches: MatchRecord[],
  _sessions: BadmintonSession[] = [],
  _bettingPayments: BettingPayment[] = [],
  minimumMatches = 3,
) {
  void _sessions;
  void _bettingPayments;
  const stats = new Map<string, { matchesPlayed: number; wins: number }>();
  for (const id of playerIds) {
    stats.set(id, { matchesPlayed: 0, wins: 0 });
  }

  for (const match of matches) {
    if (match.status !== "completed") continue;
    for (const id of match.teamAPlayerIds) {
      const entry = stats.get(id);
      if (entry) {
        entry.matchesPlayed += 1;
        if (match.winningTeam === "A") entry.wins += 1;
      }
    }
    for (const id of match.teamBPlayerIds) {
      const entry = stats.get(id);
      if (entry) {
        entry.matchesPlayed += 1;
        if (match.winningTeam === "B") entry.wins += 1;
      }
    }
  }

  const rows = playerIds.map((playerId) => {
    const entry = stats.get(playerId) ?? { matchesPlayed: 0, wins: 0 };
    return {
      playerId,
      matchesPlayed: entry.matchesPlayed,
      wins: entry.wins,
      winPercentage: entry.matchesPlayed === 0 ? 0 : (entry.wins / entry.matchesPlayed) * 100,
    };
  });

  return {
    mostWins: [...rows]
      .filter((row) => row.wins > 0)
      .sort((a, b) => b.wins - a.wins || b.winPercentage - a.winPercentage)[0] ?? null,
    bestWinPercentage: [...rows]
      .filter((row) => row.matchesPlayed >= minimumMatches)
      .sort((a, b) => b.winPercentage - a.winPercentage || b.wins - a.wins)[0] ?? null,
  };
}

/**
 * Compute Session MVP strictly from the current session's completed matches using:
 * 50% win percentage + 30% normalized total wins + 20% participation consistency.
 * Requires >= 3 completed matches to win MVP; betting profit/loss is intentionally excluded.
 */
export function calculateSessionMvp(
  participantIds: readonly string[],
  sessionMatches: readonly MatchRecord[],
  playerName: (id: string) => string,
  minimumMatches = 3,
): SessionMvpResult {
  const completedMatches = sessionMatches.filter((match) => match.status === "completed");
  const allIds = [...new Set([
    ...participantIds,
    ...completedMatches.flatMap((match) => [...match.teamAPlayerIds, ...match.teamBPlayerIds]),
  ])];

  const baseStats = allIds.map((playerId) => {
    const played = completedMatches.filter((match) =>
      match.teamAPlayerIds.includes(playerId) || match.teamBPlayerIds.includes(playerId));
    const wins = played.filter((match) =>
      (match.winningTeam === "A" && match.teamAPlayerIds.includes(playerId))
      || (match.winningTeam === "B" && match.teamBPlayerIds.includes(playerId))).length;
    const matchesPlayed = played.length;
    const losses = matchesPlayed - wins;
    const winPercentage = matchesPlayed === 0 ? 0 : (wins / matchesPlayed) * 100;
    return { playerId, matchesPlayed, wins, losses, winPercentage };
  });

  const maxMatchesPlayed = baseStats.reduce((max, row) => Math.max(max, row.matchesPlayed), 0);
  const maxWins = baseStats.reduce((max, row) => Math.max(max, row.wins), 0);

  const scored: SessionMvpEntry[] = baseStats.map((row) => {
    const consistencyPercentage = maxMatchesPlayed === 0 ? 0 : (row.matchesPlayed / maxMatchesPlayed) * 100;
    const winsNorm = maxWins === 0 ? 0 : (row.wins / maxWins) * 100;
    const rawScore = 0.5 * row.winPercentage + 0.3 * winsNorm + 0.2 * consistencyPercentage;
    const mvpScore = Math.round(rawScore * 10) / 10;
    return {
      playerId: row.playerId,
      name: playerName(row.playerId),
      matchesPlayed: row.matchesPlayed,
      wins: row.wins,
      losses: row.losses,
      winPercentage: row.winPercentage,
      consistencyPercentage,
      mvpScore,
      eligible: row.matchesPlayed >= minimumMatches,
    };
  });

  const leaderboard = [...scored].sort((a, b) =>
    Number(b.eligible) - Number(a.eligible)
    || b.mvpScore - a.mvpScore
    || b.wins - a.wins
    || b.winPercentage - a.winPercentage
    || b.matchesPlayed - a.matchesPlayed
    || a.name.localeCompare(b.name),
  );

  const eligibleEntries = leaderboard.filter((entry) => entry.eligible);
  if (eligibleEntries.length === 0) {
    return {
      eligibleMinimumMatches: minimumMatches,
      maxMatchesPlayed,
      winners: [],
      leaderboard,
      explanation: `MVP not decided – insufficient matches (need at least ${minimumMatches} completed matches).`,
    };
  }

  const topScore = eligibleEntries[0].mvpScore;
  const winners = eligibleEntries.filter((entry) => Math.abs(entry.mvpScore - topScore) < 0.05);
  const lead = winners[0];
  const explanation = winners.length > 1
    ? `Shared MVP at ${lead.mvpScore.toFixed(1)} pts (${lead.wins}W–${lead.losses}L, ${lead.winPercentage.toFixed(0)}% win rate across ${lead.matchesPlayed} matches).`
    : `Highest performance score (${lead.mvpScore.toFixed(1)}/100) with ${lead.wins} wins in ${lead.matchesPlayed} matches (${lead.winPercentage.toFixed(0)}% win rate).`;

  return {
    eligibleMinimumMatches: minimumMatches,
    maxMatchesPlayed,
    winners,
    leaderboard,
    explanation,
  };
}

export type HeadToHead = {
  matches: number;
  winsA: number;
  winsB: number;
  /** Points scored by A minus points scored by B, across matches that recorded game scores. */
  pointDiffA: number;
  /** Net betting for A against B in paise: positive means A is ahead. */
  netBettingAPaise: number;
  /** Results for A in the last five meetings, oldest first. */
  lastFiveA: Array<"W" | "L">;
};

function sortedCompleted(matches: readonly MatchRecord[]): MatchRecord[] {
  return matches
    .filter((match) => match.status === "completed" && match.winningTeam !== null)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.matchNumber - b.matchNumber);
}

/** Record of two players when they were on opposite teams (completed matches only). */
export function getHeadToHead(matches: readonly MatchRecord[], playerA: string, playerB: string): HeadToHead {
  const result: HeadToHead = { matches: 0, winsA: 0, winsB: 0, pointDiffA: 0, netBettingAPaise: 0, lastFiveA: [] };
  const results: Array<"W" | "L"> = [];

  for (const match of sortedCompleted(matches)) {
    const aOnA = match.teamAPlayerIds.includes(playerA);
    const aOnB = match.teamBPlayerIds.includes(playerA);
    const bOnA = match.teamAPlayerIds.includes(playerB);
    const bOnB = match.teamBPlayerIds.includes(playerB);
    if (!((aOnA && bOnB) || (aOnB && bOnA))) continue;

    const aWon = (aOnA && match.winningTeam === "A") || (aOnB && match.winningTeam === "B");
    const stake = match.bettingPairs[0]?.amountPaise ?? 0;
    result.matches += 1;
    if (aWon) result.winsA += 1; else result.winsB += 1;
    result.netBettingAPaise += aWon ? stake : -stake;
    results.push(aWon ? "W" : "L");

    for (const game of match.gameScores ?? []) {
      result.pointDiffA += aOnA ? game.teamAPoints - game.teamBPoints : game.teamBPoints - game.teamAPoints;
    }
  }

  result.lastFiveA = results.slice(-5);
  return result;
}

/** A player's last `count` results, oldest first, for form dots. */
export function getRecentForm(matches: readonly MatchRecord[], playerId: string, count = 5): Array<"W" | "L"> {
  const form: Array<"W" | "L"> = [];
  for (const match of sortedCompleted(matches)) {
    const onA = match.teamAPlayerIds.includes(playerId);
    const onB = match.teamBPlayerIds.includes(playerId);
    if (!onA && !onB) continue;
    form.push((onA && match.winningTeam === "A") || (onB && match.winningTeam === "B") ? "W" : "L");
  }
  return form.slice(-count);
}
