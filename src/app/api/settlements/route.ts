import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireManageGroupContext } from "@/lib/supabase/repository";

const createSettlementBodySchema = z.object({
  groupId: z.string().uuid(),
  fromPlayerId: z.string().uuid(),
  toPlayerId: z.string().uuid(),
  amountPaise: z.number().int().positive(),
}).refine((value) => value.fromPlayerId !== value.toPlayerId, "A player cannot pay themselves.");

export async function POST(request: Request) {
  const parsed = createSettlementBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid settlement payload.");
  }

  const { groupId, fromPlayerId, toPlayerId, amountPaise } = parsed.data;
  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { data, error } = await auth.supabase
    .from("settlements")
    .insert({
      group_id: groupId,
      from_player_id: fromPlayerId,
      to_player_id: toPlayerId,
      amount_paise: amountPaise,
      settlement_type: "betting",
    })
    .select("id, from_player_id, to_player_id, amount_paise, created_at")
    .single();

  if (error || !data) {
    return apiError(error?.message ?? "Could not record settlement.");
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
