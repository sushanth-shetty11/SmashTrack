"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig, type SupabaseConfig } from "@/lib/supabase/config";

export function createSupabaseBrowserClient(overrideConfig?: SupabaseConfig | null) {
  const config = overrideConfig ?? getSupabaseConfig();
  if (!config) {
    throw new Error("Supabase environment variables are not configured.");
  }
  return createBrowserClient(config.url, config.anonKey);
}
