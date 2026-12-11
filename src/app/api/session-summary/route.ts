import { NextResponse } from "next/server";
import { apiError, loadSessionSummaryByCode } from "@/lib/supabase/repository";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return apiError("Session summary lookup requires a cloud database connection.", 503);
  }

  const url = new URL(request.url);
  const rawCode = url.searchParams.get("code")?.trim().toUpperCase() ?? "";
  if (rawCode.length < 4 || rawCode.length > 16 || !/^[A-Z0-9-]+$/.test(rawCode)) {
    return apiError("Enter a valid 4–16 character session summary code.");
  }

  try {
    const summary = await loadSessionSummaryByCode(rawCode);
    if (!summary) {
      return apiError("No session found with that summary code.", 404);
    }
    return NextResponse.json({ summary });
  } catch (error) {
    return apiError(error instanceof Error ? error.message : "Could not load session summary.", 500);
  }
}
