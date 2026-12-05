import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let browserSupabaseClient: SupabaseClient | undefined;

function readOptionalBrowserSupabaseEnv(): { url: string; publishableKey: string } | null {
  const url = import.meta.env["VITE_SUPABASE_URL"];
  const publishableKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];

  if (
    typeof url !== "string" ||
    url.trim().length === 0 ||
    typeof publishableKey !== "string" ||
    publishableKey.trim().length === 0
  ) {
    return null;
  }

  return {
    url: url.trim(),
    publishableKey: publishableKey.trim(),
  };
}

export function isSupabaseBrowserConfigured(): boolean {
  return readOptionalBrowserSupabaseEnv() !== null;
}

function readBrowserSupabaseEnv(): { url: string; publishableKey: string } {
  const configured = readOptionalBrowserSupabaseEnv();
  if (!configured) {
    throw new Error("Authentication service is not configured.");
  }
  return configured;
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
