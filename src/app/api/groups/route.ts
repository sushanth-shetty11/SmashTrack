import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, mapGroupRow, requireAuthenticatedContext } from "@/lib/supabase/repository";

const groupActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    name: z.string().trim().min(1, "Enter a group name.").max(80, "Group name must be 80 characters or fewer."),
  }),
  z.object({
    action: z.literal("join"),
    inviteCode: z.string().trim().min(4, "Enter a valid invite code.").max(20),
  }),
]);

export async function POST(request: Request) {
  const auth = await requireAuthenticatedContext();
  if ("errorResponse" in auth) return auth.errorResponse;

  const parsed = groupActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid group request.");
  }

  if (parsed.data.action === "create") {
    const { data, error } = await auth.supabase.rpc("create_group_with_owner", {
      p_name: parsed.data.name,
    });
    if (error || !data?.length) {
      return apiError(error?.message ?? "Could not create group.");
    }
    return NextResponse.json({ group: mapGroupRow({ ...data[0], created_at: new Date().toISOString() }) }, { status: 201 });
  }

  const { data, error } = await auth.supabase.rpc("join_group_by_invite", {
    p_invite_code: parsed.data.inviteCode,
  });
  if (error || !data?.length) {
    return apiError(error?.message ?? "Could not join group.");
  }
  return NextResponse.json({ group: mapGroupRow({ ...data[0], created_at: new Date().toISOString() }) });
}
