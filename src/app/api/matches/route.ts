import { NextResponse } from "next/server";
import { z } from "zod";
import { matchSchema } from "@/lib/matches";
import { apiError, requireManageGroupContext } from "@/lib/supabase/repository";

const startMatchBodySchema = z.object({
  groupId: z.string().uuid(),
  match: matchSchema,
});

export async function POST(request: Request) {
  const parsed = startMatchBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid match payload.");
  }

  const { groupId, match } = parsed.data;
  if (match.status !== "in_progress" || match.winningTeam !== null) {
    return apiError("New matches must start in progress without a winning team.");
  }

  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { data: sessionRow, error: sessionError } = await auth.supabase
    .from("sessions")
    .select("status, players_confirmed")
    .eq("group_id", groupId)
    .eq("id", match.sessionId)
    .single();

  if (sessionError || !sessionRow) {
    return apiError(sessionError?.message ?? "Session not found.", 404);
  }
  if (!sessionRow.players_confirmed) {
    return apiError("Confirm attending players before starting a match.");
  }
  if (sessionRow.status === "completed" || sessionRow.status === "cancelled") {
    return apiError("Cannot start a match in a closed session.");
  }

  const wasScheduled = sessionRow.status === "scheduled";
  if (wasScheduled) {
    const { error: activateError } = await auth.supabase
      .from("sessions")
      .update({ status: "active", updated_at: new Date().toISOString() })
      .eq("group_id", groupId)
      .eq("id", match.sessionId);
    if (activateError) {
      return apiError(activateError.message);
    }
  }

  const { error: rpcError } = await auth.supabase.rpc("save_match_result", {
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
    p_winning_team: match.winningTeam,
  });

  if (rpcError) {
    if (wasScheduled) {
      await auth.supabase
        .from("sessions")
        .update({ status: "scheduled", updated_at: new Date().toISOString() })
        .eq("group_id", groupId)
        .eq("id", match.sessionId);
    }
    return apiError(rpcError.message);
  }

  return NextResponse.json({ id: match.id }, { status: 201 });
}
