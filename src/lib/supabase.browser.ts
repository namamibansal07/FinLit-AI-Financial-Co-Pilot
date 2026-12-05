import { createClientOnlyFn } from "@tanstack/react-start";

const loadBrowserSupabaseModule = createClientOnlyFn(() => import("./supabase.client"));

export async function checkSupabaseBrowserConfigured(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const mod = await loadBrowserSupabaseModule();
  return mod.isSupabaseBrowserConfigured();
}

export async function getBrowserSupabaseClient() {
  const mod = await loadBrowserSupabaseModule();
  return mod.getSupabaseBrowserClient();
}
