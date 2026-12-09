import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireManageGroupContext } from "@/lib/supabase/repository";

const createSettlementBodySchema = z.object({
  id: z.string().uuid().optional(),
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

  const { id, groupId, fromPlayerId, toPlayerId, amountPaise } = parsed.data;
  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const [txRes, settlementsRes] = await Promise.all([
    auth.supabase
      .from("financial_transactions")
      .select("from_player_id, to_player_id, amount_paise")
      .eq("group_id", groupId)
      .or(`from_player_id.eq.${fromPlayerId},to_player_id.eq.${fromPlayerId},from_player_id.eq.${toPlayerId},to_player_id.eq.${toPlayerId}`),
    auth.supabase
      .from("settlements")
      .select("from_player_id, to_player_id, amount_paise")
      .eq("group_id", groupId)
      .eq("settlement_type", "betting")
      .or(`from_player_id.eq.${fromPlayerId},to_player_id.eq.${fromPlayerId},from_player_id.eq.${toPlayerId},to_player_id.eq.${toPlayerId}`),
  ]);

  if (txRes.error || settlementsRes.error) {
    return apiError(txRes.error?.message ?? settlementsRes.error?.message ?? "Could not verify balances.");
  }

  let fromBalance = 0;
  let toBalance = 0;
  for (const row of txRes.data ?? []) {
    const amount = Number(row.amount_paise);
    if (row.from_player_id === fromPlayerId) fromBalance -= amount;
    if (row.to_player_id === fromPlayerId) fromBalance += amount;
    if (row.from_player_id === toPlayerId) toBalance -= amount;
    if (row.to_player_id === toPlayerId) toBalance += amount;
  }
  for (const row of settlementsRes.data ?? []) {
    const amount = Number(row.amount_paise);
    if (row.from_player_id === fromPlayerId) fromBalance += amount;
    if (row.to_player_id === fromPlayerId) fromBalance -= amount;
    if (row.from_player_id === toPlayerId) toBalance += amount;
    if (row.to_player_id === toPlayerId) toBalance -= amount;
  }

  const maxAllowed = Math.min(-fromBalance, toBalance);
  if (fromBalance >= 0 || toBalance <= 0 || amountPaise > maxAllowed) {
    return apiError("Settlement amount exceeds the current net betting balance.");
  }

  const { data, error } = await auth.supabase
    .from("settlements")
    .insert({
      ...(id ? { id } : {}),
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
