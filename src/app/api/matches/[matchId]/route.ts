import { NextResponse } from "next/server";
import { z } from "zod";
import { matchSchema } from "@/lib/matches";
import { apiError, requireManageGroupContext } from "@/lib/supabase/repository";

const updateMatchBodySchema = z.object({
  groupId: z.string().uuid(),
  match: matchSchema,
});

const deleteMatchBodySchema = z.object({
  groupId: z.string().uuid(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  const { matchId } = await context.params;
  const parsed = updateMatchBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid match payload.");
  }

  const { groupId, match } = parsed.data;
  if (match.id !== matchId) {
    return apiError("Match ID mismatch.");
  }

  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { error } = await auth.supabase.rpc("save_match_result", {
    p_group_id: groupId,
    p_match_id: match.id,
    p_session_id: match.sessionId,
    p_match_number: match.matchNumber,
    p_team_a: match.teamAPlayerIds,
    p_team_b: match.teamBPlayerIds,
    p_betting_pairs: match.bettingPairs.map((pair) => ({
      id: pair.id,
      player_a_id: pair.playerAId,
      player_b_id: pair.playerBId,
      amount_paise: pair.amountPaise,
    })),
    p_status: match.status,
    p_winning_team: match.winningTeam as unknown as string,
    p_game_scores: match.gameScores ?? [],
  });

  if (error) {
    return apiError(error.message);
  }

  return NextResponse.json({ id: match.id });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  const { matchId } = await context.params;
  const parsed = deleteMatchBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError("Group ID is required.");
  }

  const { groupId } = parsed.data;
  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { error } = await auth.supabase.rpc("delete_match_record", {
    p_group_id: groupId,
    p_match_id: matchId,
  });

  if (error) {
    return apiError(error.message);
  }

  return NextResponse.json({ ok: true });
}
