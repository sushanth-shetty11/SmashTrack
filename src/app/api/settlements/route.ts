import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireManageGroupContext } from "@/lib/supabase/repository";

const createSettlementBodySchema = z.object({
  // Required so retries are idempotent: the same id never records a payment twice.
  id: z.string().uuid(),
  groupId: z.string().uuid(),
  sessionId: z.string().uuid().optional(),
  fromPlayerId: z.string().uuid(),
  toPlayerId: z.string().uuid(),
  amountPaise: z.number().int().positive(),
  settlementType: z.enum(["betting", "combined"]).default("betting"),
}).refine((value) => value.fromPlayerId !== value.toPlayerId, "A player cannot pay themselves.");

export async function POST(request: Request) {
  const parsed = createSettlementBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid settlement payload.");
  }

  const { id, groupId, sessionId, fromPlayerId, toPlayerId, amountPaise, settlementType } = parsed.data;
  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  // Balance verification and insert run atomically in Postgres under a per-group lock.
  const { data, error } = await auth.supabase.rpc("create_settlement", {
    p_group_id: groupId,
    p_id: id,
    // The function accepts NULL (no session); generated types can't express nullable arguments.
    p_session_id: (sessionId ?? null) as string,
    p_from: fromPlayerId,
    p_to: toPlayerId,
    p_amount: amountPaise,
    p_type: settlementType,
  });

  if (error || !data) {
    if (error?.code === "SM409") return apiError(error.message, 409);
    if (error?.code === "42501") return apiError(error.message, 403);
    return apiError(error?.message ?? "Could not record settlement.");
  }

  return NextResponse.json({
    payment: {
      id: data.id,
      fromPlayerId: data.from_player_id,
      toPlayerId: data.to_player_id,
      amountPaise: Number(data.amount_paise),
      settlementType: data.settlement_type === "combined" ? "combined" : "betting",
      createdAt: data.created_at,
    },
  }, { status: 201 });
}
