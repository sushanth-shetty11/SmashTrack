import { NextResponse } from "next/server";
import { z } from "zod";
import { canDeleteSession, sessionSchema } from "@/lib/finance";
import type { Database, Json } from "@/lib/supabase/database.types";
import { apiError, requireManageGroupContext } from "@/lib/supabase/repository";

const updateSessionBodySchema = z.object({
  groupId: z.string().uuid(),
  session: sessionSchema,
});

const deleteSessionBodySchema = z.object({
  groupId: z.string().uuid(),
  deleteSummary: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await context.params;
  const parsed = updateSessionBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid session payload.");
  }

  const { groupId, session } = parsed.data;
  if (session.id !== sessionId) {
    return apiError("Session ID mismatch.");
  }
  if (session.endTime <= session.startTime) {
    return apiError("End time must be later than start time.");
  }

  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const [
    { data: existingSession, error: fetchError },
    { data: existingAttendees, error: attendeesFetchError },
    { count: courtPaymentCount, error: paymentCountError },
  ] = await Promise.all([
    auth.supabase
      .from("sessions")
      .select("status, booked_by_player_id, court_cost_paise")
      .eq("group_id", groupId)
      .eq("id", sessionId)
      .single(),
    auth.supabase
      .from("session_players")
      .select("player_id")
      .eq("group_id", groupId)
      .eq("session_id", sessionId),
    auth.supabase
      .from("court_payments")
      .select("id", { count: "exact", head: true })
      .eq("group_id", groupId)
      .eq("session_id", sessionId),
  ]);

  if (fetchError || !existingSession) {
    return apiError(fetchError?.message ?? "Session not found.", 404);
  }

  if (attendeesFetchError || paymentCountError) {
    return apiError(attendeesFetchError?.message ?? paymentCountError?.message ?? "Could not inspect session.");
  }

  const currentAttendeeIds = new Set((existingAttendees ?? []).map((row) => row.player_id as string));
  const nextAttendeeIds = new Set(session.playerIds);
  const toInsert = session.playerIds.filter((id) => !currentAttendeeIds.has(id));
  const toDelete = [...currentAttendeeIds].filter((id) => !nextAttendeeIds.has(id));

  if (toDelete.length > 0 && existingSession.status !== "scheduled" && existingSession.status !== "active") {
    return apiError("Players cannot be removed after a session is closed.");
  }
  if (toDelete.length > 0 && existingSession.status === "active") {
    // A live session lets a player leave until they have played a match in it.
    const { data: playedRows, error: playedError } = await auth.supabase
      .from("match_players")
      .select("player_id, matches!inner(session_id, status)")
      .eq("group_id", groupId)
      .eq("matches.session_id", sessionId)
      .neq("matches.status", "abandoned")
      .in("player_id", toDelete);
    if (playedError) {
      return apiError(playedError.message);
    }
    if ((playedRows ?? []).length > 0) {
      return apiError("Players who have played a match cannot be removed from the session.");
    }
  }
  if (toInsert.length > 0 && existingSession.status !== "scheduled" && existingSession.status !== "active") {
    return apiError("Players cannot be added after a session is closed.");
  }
  if ((toInsert.length > 0 || toDelete.length > 0) && (courtPaymentCount ?? 0) > 0) {
    return apiError("Attendance cannot change after court payments are recorded.");
  }

  // Insert new attendees (including any new booker) before updating booked_by_player_id and removing dropped players.
  if (toInsert.length > 0) {
    const { error: insertAttendeesError } = await auth.supabase
      .from("session_players")
      .upsert(
        toInsert.map((playerId) => ({
          group_id: groupId,
          session_id: sessionId,
          player_id: playerId,
        })),
        { onConflict: "session_id,player_id" },
      );
    if (insertAttendeesError) {
      return apiError(insertAttendeesError.message);
    }
  }

  // Only include court_cost_paise / booked_by_player_id when changed so Postgres
  // does not fire after-update-of-court_cost_paise triggers unnecessarily.
  const updatePayload: Database["public"]["Tables"]["sessions"]["Update"] = {
    name: session.name || "Badminton session",
    session_date: session.sessionDate,
    start_time: session.startTime,
    end_time: session.endTime,
    default_bet_paise: session.defaultBetPaise,
    status: session.status,
    players_confirmed: session.playersConfirmed,
    workflow_step: session.workflowStep,
    last_match_format: session.lastMatchFormat ?? "2v2",
    draft_team_a_player_ids: session.draftTeamAPlayerIds,
    draft_team_b_player_ids: session.draftTeamBPlayerIds,
    draft_betting_pairs: session.draftBettingPairs as unknown as NonNullable<Json>,
    updated_at: new Date().toISOString(),
  };

  if (session.courtCostPaise !== Number(existingSession.court_cost_paise)) {
    updatePayload.court_cost_paise = session.courtCostPaise;
  }
  if (session.bookedByPlayerId !== existingSession.booked_by_player_id) {
    updatePayload.booked_by_player_id = session.bookedByPlayerId;
  }

  const { error: updateError } = await auth.supabase
    .from("sessions")
    .update(updatePayload)
    .eq("group_id", groupId)
    .eq("id", sessionId);

  if (updateError) {
    return apiError(updateError.message);
  }

  if (toDelete.length > 0) {
    const { error: deleteAttendeesError } = await auth.supabase
      .from("session_players")
      .delete()
      .eq("group_id", groupId)
      .eq("session_id", sessionId)
      .in("player_id", toDelete);
    if (deleteAttendeesError) {
      return apiError(deleteAttendeesError.message);
    }
  }

  return NextResponse.json({ id: sessionId });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await context.params;
  const parsed = deleteSessionBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError("Group ID is required.");
  }

  const { groupId, deleteSummary } = parsed.data;
  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  if (deleteSummary) {
    const { data, error } = await auth.supabase.rpc("delete_session_summary", {
      p_group_id: groupId,
      p_session_id: sessionId,
    });
    if (error) {
      return apiError(error.message);
    }
    return NextResponse.json({
      ok: true,
      deletedSettlementIds: Array.isArray(data) ? data : [],
    });
  }

  const [{ data: sessionRow }, { count: matchCount }, { count: paymentCount }] = await Promise.all([
    auth.supabase
      .from("sessions")
      .select("status")
      .eq("group_id", groupId)
      .eq("id", sessionId)
      .maybeSingle(),
    auth.supabase
      .from("matches")
      .select("id", { count: "exact", head: true })
      .eq("group_id", groupId)
      .eq("session_id", sessionId),
    auth.supabase
      .from("court_payments")
      .select("id", { count: "exact", head: true })
      .eq("group_id", groupId)
      .eq("session_id", sessionId),
  ]);

  if (!sessionRow) {
    return apiError("Session not found.", 404);
  }

  const isDeletable = canDeleteSession(
    {
      status: sessionRow.status,
      courtPayments: Array.from({ length: paymentCount ?? 0 }),
    },
    matchCount ?? 0,
  );
  if (!isDeletable) {
    return apiError("Sessions with matches or recorded payments are kept as financial history.");
  }

  const { error } = await auth.supabase
    .from("sessions")
    .delete()
    .eq("group_id", groupId)
    .eq("id", sessionId);

  if (error) {
    return apiError(error.message);
  }

  return NextResponse.json({ ok: true });
}
