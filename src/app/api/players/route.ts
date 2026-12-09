import { NextResponse } from "next/server";
import { z } from "zod";
import { playerFormSchema } from "@/lib/players";
import { apiError, mapPlayerRow, requireManageGroupContext } from "@/lib/supabase/repository";

const createPlayerSchema = playerFormSchema.extend({
  id: z.string().uuid().optional(),
  groupId: z.string().uuid(),
});

export async function POST(request: Request) {
  const parsed = createPlayerSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Invalid player details.");
  }

  const auth = await requireManageGroupContext(parsed.data.groupId);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { data, error } = await auth.supabase
    .from("players")
    .insert({
      ...(parsed.data.id ? { id: parsed.data.id } : {}),
      group_id: parsed.data.groupId,
      name: parsed.data.name,
      skill_rating: parsed.data.skillRating,
      is_active: true,
    })
    .select("id, name, skill_rating, is_active, created_at")
    .single();

  if (error || !data) {
    return apiError(error?.message ?? "Could not create player.");
  }

  return NextResponse.json({ player: mapPlayerRow(data) }, { status: 201 });
}
