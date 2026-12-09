import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireAuthenticatedContext } from "@/lib/supabase/repository";

const patchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_role"),
    userId: z.string().uuid(),
    role: z.enum(["organizer", "recorder", "viewer"]),
  }),
  z.object({
    action: z.literal("regenerate_invite"),
  }),
]);

const deleteSchema = z.object({
  userId: z.string().uuid(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ groupId: string }> },
) {
  const auth = await requireAuthenticatedContext();
  if ("errorResponse" in auth) return auth.errorResponse;

  const { groupId } = await context.params;
  const parsed = patchSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid request.");
  }

  if (parsed.data.action === "regenerate_invite") {
    const { data, error } = await auth.supabase.rpc("regenerate_group_invite_code", {
      p_group_id: groupId,
    });
    if (error) return apiError(error.message, 403);
    return NextResponse.json({ inviteCode: data });
  }

  const { error } = await auth.supabase.rpc("update_group_member_role", {
    p_group_id: groupId,
    p_target_user_id: parsed.data.userId,
    p_role: parsed.data.role,
  });
  if (error) return apiError(error.message, 403);
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ groupId: string }> },
) {
  const auth = await requireAuthenticatedContext();
  if ("errorResponse" in auth) return auth.errorResponse;

  const { groupId } = await context.params;
  const parsed = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid member identifier.");
  }

  const { error } = await auth.supabase.rpc("remove_group_member", {
    p_group_id: groupId,
    p_target_user_id: parsed.data.userId,
  });
  if (error) return apiError(error.message, 403);
  return NextResponse.json({ ok: true });
}
