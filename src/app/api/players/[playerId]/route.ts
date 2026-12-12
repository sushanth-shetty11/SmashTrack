import { NextResponse } from "next/server";
import { z } from "zod";
import { playerFormSchema } from "@/lib/players";
import type { Database } from "@/lib/supabase/database.types";
import { apiError, mapPlayerRow, requireManageGroupContext } from "@/lib/supabase/repository";

const updatePlayerSchema = playerFormSchema.partial().extend({
  groupId: z.string().uuid(),
  isActive: z.boolean().optional(),
});

const deletePlayerSchema = z.object({
  groupId: z.string().uuid(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ playerId: string }> },
) {
  const { playerId } = await context.params;
  const parsed = updatePlayerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid player update.");
  }

  const auth = await requireManageGroupContext(parsed.data.groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const updates: Database["public"]["Tables"]["players"]["Update"] = { updated_at: new Date().toISOString() };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.isActive !== undefined) updates.is_active = parsed.data.isActive;

  const { data, error } = await auth.supabase
    .from("players")
    .update(updates)
    .eq("group_id", parsed.data.groupId)
    .eq("id", playerId)
    .select("id, name, is_active, created_at")
    .single();

  if (error || !data) {
    return apiError(error?.message ?? "Could not update player.");
  }

  return NextResponse.json({ player: mapPlayerRow(data) });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ playerId: string }> },
) {
  const { playerId } = await context.params;
  const parsed = deletePlayerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Group ID is required.");
  }

  const { groupId } = parsed.data;
  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  // Remove the player from any scheduled sessions where they are not the court booker in batched queries.
  const { data: scheduledSessions } = await auth.supabase
    .from("sessions")
    .select("id, booked_by_player_id")
    .eq("group_id", groupId)
    .eq("status", "scheduled");

  const nonBookerSessionIds = (scheduledSessions ?? [])
    .filter((session) => session.booked_by_player_id !== playerId)
    .map((session) => session.id as string);

  if (nonBookerSessionIds.length > 0) {
    const { data: deletedRows } = await auth.supabase
      .from("session_players")
      .delete()
      .eq("group_id", groupId)
      .eq("player_id", playerId)
      .in("session_id", nonBookerSessionIds)
      .select("session_id");

    const affectedSessionIds = [...new Set((deletedRows ?? []).map((row) => row.session_id as string))];
    if (affectedSessionIds.length > 0) {
      await auth.supabase
        .from("sessions")
        .update({
          players_confirmed: false,
          workflow_step: "players",
          draft_team_a_player_ids: [],
          draft_team_b_player_ids: [],
          draft_betting_pairs: [],
          updated_at: new Date().toISOString(),
        })
        .eq("group_id", groupId)
        .in("id", affectedSessionIds);
    }
  }

  const { error: deleteError } = await auth.supabase
    .from("players")
    .delete()
    .eq("group_id", groupId)
    .eq("id", playerId);

  if (!deleteError) {
    return NextResponse.json({ mode: "deleted" });
  }

  // Historical records reference this player (ON DELETE RESTRICT); archive instead of breaking ledger integrity.
  if (deleteError.code === "23503") {
    const { error: archiveError } = await auth.supabase
      .from("players")
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .eq("group_id", groupId)
      .eq("id", playerId);
    if (archiveError) return apiError(archiveError.message);
    return NextResponse.json({ mode: "archived" });
  }

  return apiError(deleteError.message);
}
