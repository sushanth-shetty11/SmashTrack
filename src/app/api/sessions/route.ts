import { NextResponse } from "next/server";
import { z } from "zod";
import { sessionSchema } from "@/lib/finance";
import { apiError, requireManageGroupContext } from "@/lib/supabase/repository";

const createSessionBodySchema = z.object({
  groupId: z.string().uuid(),
  session: sessionSchema,
});

export async function POST(request: Request) {
  const parsed = createSessionBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid session payload.");
  }

  const { groupId, session } = parsed.data;
  if (session.endTime <= session.startTime) {
    return apiError("End time must be later than start time.");
  }

  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { error: insertError } = await auth.supabase
    .from("sessions")
    .insert({
      id: session.id,
      group_id: groupId,
      name: session.name || "Badminton session",
      session_date: session.sessionDate,
      start_time: session.startTime,
      end_time: session.endTime,
      court_cost_paise: session.courtCostPaise,
      booked_by_player_id: session.bookedByPlayerId,
      default_bet_paise: session.defaultBetPaise,
      status: session.status,
      ...(session.summaryCode ? { summary_code: session.summaryCode } : {}),
      players_confirmed: session.playersConfirmed,
      workflow_step: session.workflowStep,
      last_match_format: session.lastMatchFormat ?? "2v2",
      draft_team_a_player_ids: session.draftTeamAPlayerIds,
      draft_team_b_player_ids: session.draftTeamBPlayerIds,
      draft_betting_pairs: session.draftBettingPairs,
    });

  if (insertError) {
    // A retried request (same client-generated id) must succeed, and still finish the attendee upsert below.
    if (insertError.code === "23505") {
      const { data: existing } = await auth.supabase
        .from("sessions")
        .select("id")
        .eq("group_id", groupId)
        .eq("id", session.id)
        .maybeSingle();
      if (!existing) return apiError(insertError.message, 409);
    } else {
      return apiError(insertError.message);
    }
  }

  const additionalAttendees = session.playerIds.filter((id) => id !== session.bookedByPlayerId);
  if (additionalAttendees.length > 0) {
    const { error: attendeesError } = await auth.supabase
      .from("session_players")
      .upsert(
        additionalAttendees.map((playerId) => ({
          group_id: groupId,
          session_id: session.id,
          player_id: playerId,
        })),
        { onConflict: "session_id,player_id" },
      );

    if (attendeesError) {
      return apiError(attendeesError.message);
    }
  }

  return NextResponse.json({ id: session.id }, { status: 201 });
}
