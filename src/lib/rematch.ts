import type { MatchRecord } from "@/lib/matches";

export type RematchKind = "same" | "swap";

export type RematchTeams = { teamA: string[]; teamB: string[] };

/**
 * Teams for the next match, built from one that was just played.
 * - same: identical teams again.
 * - swap: partners trade places across the net (2v2 only): A1+A2 vs B1+B2 becomes A1+B1 vs A2+B2.
 * Returns null when the option does not apply (a 1v1 has no partners to swap).
 */
export function buildRematchTeams(
  match: Pick<MatchRecord, "teamAPlayerIds" | "teamBPlayerIds">,
  kind: RematchKind,
): RematchTeams | null {
  const a = match.teamAPlayerIds;
  const b = match.teamBPlayerIds;
  if (kind === "same") return { teamA: [...a], teamB: [...b] };
  if (a.length !== 2 || b.length !== 2) return null;
  return { teamA: [a[0], b[0]], teamB: [a[1], b[1]] };
}

/** True when nobody in these teams is already on court in another live match. */
export function teamsAreFree(teams: RematchTeams, busyPlayerIds: ReadonlySet<string>): boolean {
  return [...teams.teamA, ...teams.teamB].every((id) => !busyPlayerIds.has(id));
}
