import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireManageGroupContext } from "@/lib/supabase/repository";

const courtPaymentBodySchema = z.object({
  id: z.string().uuid().optional(),
  groupId: z.string().uuid(),
  fromPlayerId: z.string().uuid(),
  amountPaise: z.number().int().positive(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await context.params;
  const parsed = courtPaymentBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid payment details.");
  }

  const { id, groupId, fromPlayerId, amountPaise } = parsed.data;
  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { data: sessionRow, error: sessionError } = await auth.supabase
    .from("sessions")
    .select("status, booked_by_player_id")
    .eq("group_id", groupId)
    .eq("id", sessionId)
    .single();

  if (sessionError || !sessionRow) {
    return apiError(sessionError?.message ?? "Session not found.", 404);
  }
  if (sessionRow.status === "cancelled") {
    return apiError("Court payments cannot be recorded for a cancelled session.");
  }

  const { data, error } = await auth.supabase
    .from("court_payments")
    .insert({
      ...(id ? { id } : {}),
      group_id: groupId,
      session_id: sessionId,
      from_player_id: fromPlayerId,
      to_player_id: sessionRow.booked_by_player_id,
      amount_paise: amountPaise,
    })
    .select("id, from_player_id, to_player_id, amount_paise, created_at")
    .single();

  if (error || !data) {
    return apiError(error?.message ?? "Could not record court payment.");
  }

  return NextResponse.json({
    payment: {
      id: data.id,
      fromPlayerId: data.from_player_id,
      toPlayerId: data.to_player_id,
      amountPaise: Number(data.amount_paise),
      createdAt: data.created_at,
    },
  }, { status: 201 });
}
