"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig, type SupabaseConfig } from "@/lib/supabase/config";
import type { Database } from "@/lib/supabase/database.types";

type BrowserClient = ReturnType<typeof createBrowserClient<Database>>;

let cachedClient: { key: string; client: BrowserClient } | null = null;

export function createSupabaseBrowserClient(overrideConfig?: SupabaseConfig | null): BrowserClient {
  const config = overrideConfig ?? getSupabaseConfig();
  if (!config) {
    throw new Error("Supabase environment variables are not configured.");
  }
  const cacheKey = `${config.url}|${config.anonKey}`;
  if (cachedClient && cachedClient.key === cacheKey) {
    return cachedClient.client;
  }
  const client = createBrowserClient<Database>(config.url, config.anonKey);
  cachedClient = { key: cacheKey, client };
  return client;
}
