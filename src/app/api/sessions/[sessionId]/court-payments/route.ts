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

  let payment = data;
  if (error?.code === "23505" && id) {
    // Retried request with the same id: return the payment that already exists.
    const { data: existing } = await auth.supabase
      .from("court_payments")
      .select("id, from_player_id, to_player_id, amount_paise, created_at")
      .eq("group_id", groupId)
      .eq("id", id)
      .maybeSingle();
    payment = existing;
  }

  if (!payment) {
    return apiError(error?.message ?? "Could not record court payment.", error?.code === "23505" ? 409 : 400);
  }

  return NextResponse.json({
    payment: {
      id: payment.id,
      fromPlayerId: payment.from_player_id,
      toPlayerId: payment.to_player_id,
      amountPaise: Number(payment.amount_paise),
      createdAt: payment.created_at,
    },
  }, { status: 201 });
}
