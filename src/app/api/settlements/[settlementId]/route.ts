import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireManageGroupContext } from "@/lib/supabase/repository";

const deleteSettlementBodySchema = z.object({
  groupId: z.string().uuid(),
});

export async function DELETE(
  request: Request,
  context: { params: Promise<{ settlementId: string }> },
) {
  const { settlementId } = await context.params;
  const parsed = deleteSettlementBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError("Group ID is required.");
  }

  const { groupId } = parsed.data;
  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { error } = await auth.supabase
    .from("settlements")
    .delete()
    .eq("group_id", groupId)
    .eq("id", settlementId);

  if (error) {
    return apiError(error.message);
  }

  return NextResponse.json({ ok: true });
}
