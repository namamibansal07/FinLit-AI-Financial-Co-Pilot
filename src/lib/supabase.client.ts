import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let browserSupabaseClient: SupabaseClient | undefined;

function readBrowserSupabaseEnv(): { url: string; publishableKey: string } {
  const url = import.meta.env["VITE_SUPABASE_URL"];
  const publishableKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];

  if (typeof url !== "string" || url.trim().length === 0) {
    throw new Error("Missing VITE_SUPABASE_URL environment variable.");
  }

  if (typeof publishableKey !== "string" || publishableKey.trim().length === 0) {
    throw new Error("Missing VITE_SUPABASE_PUBLISHABLE_KEY environment variable.");
  }

  return {
    url: url.trim(),
    publishableKey: publishableKey.trim(),
  };
}

/**
 * Returns the singleton Supabase browser client configured with cookie-based SSR session storage.
 */
export function getSupabaseBrowserClient(): SupabaseClient {
  if (typeof window === "undefined") {
    throw new Error("getSupabaseBrowserClient must only be called in a browser environment.");
  }

  if (!browserSupabaseClient) {
    const { url, publishableKey } = readBrowserSupabaseEnv();
    browserSupabaseClient = createBrowserClient(url, publishableKey);
  }

  return browserSupabaseClient;
}
