import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireManageGroupContext } from "@/lib/supabase/repository";

const deleteCourtPaymentBodySchema = z.object({
  groupId: z.string().uuid(),
});

export async function DELETE(
  request: Request,
  context: { params: Promise<{ sessionId: string; paymentId: string }> },
) {
  const { sessionId, paymentId } = await context.params;
  const parsed = deleteCourtPaymentBodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError("Group ID is required.");
  }

  const { groupId } = parsed.data;
  const auth = await requireManageGroupContext(groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { error } = await auth.supabase
    .from("court_payments")
    .delete()
    .eq("group_id", groupId)
    .eq("session_id", sessionId)
    .eq("id", paymentId);

  if (error) {
    return apiError(error.message);
  }

  return NextResponse.json({ ok: true });
}
