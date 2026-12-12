import { NextResponse } from "next/server";
import { apiError, getWorkspaceBootstrap } from "@/lib/supabase/repository";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const groupId = url.searchParams.get("groupId");
    const bootstrap = await getWorkspaceBootstrap(groupId);
    return NextResponse.json(bootstrap);
  } catch (error) {
    const raw = error instanceof Error ? error.message : "Failed to load workspace.";
    const isDbUnreachable = /fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(raw);
    return apiError(
      isDbUnreachable ? "Database service is unreachable. Start Supabase/backend and try again." : raw,
      isDbUnreachable ? 503 : 500,
    );
  }
}
