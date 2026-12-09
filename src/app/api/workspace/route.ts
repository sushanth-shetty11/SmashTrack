import { NextResponse } from "next/server";
import { apiError, getWorkspaceBootstrap } from "@/lib/supabase/repository";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const groupId = url.searchParams.get("groupId");
    const bootstrap = await getWorkspaceBootstrap(groupId);
    return NextResponse.json(bootstrap);
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Failed to load workspace.", 500);
  }
}
