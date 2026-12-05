import { type CookieOptions, createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getCookies,
  getRequestProtocol,
  type ResponseHeaderName,
  setCookie,
  setResponseHeader,
} from "@tanstack/react-start/server";

type SetCookieOptions = NonNullable<Parameters<typeof setCookie>[2]>;

function readServerSupabaseEnv(): { url: string; publishableKey: string } {
  const procEnv = typeof process !== "undefined" ? process.env : undefined;
  const metaEnv = import.meta.env as Record<string, unknown> | undefined;

  const rawUrl =
    (typeof procEnv?.["VITE_SUPABASE_URL"] === "string"
      ? procEnv["VITE_SUPABASE_URL"]
      : undefined) ??
    (typeof metaEnv?.["VITE_SUPABASE_URL"] === "string" ? metaEnv["VITE_SUPABASE_URL"] : undefined);

  const rawPublishableKey =
    (typeof procEnv?.["VITE_SUPABASE_PUBLISHABLE_KEY"] === "string"
      ? procEnv["VITE_SUPABASE_PUBLISHABLE_KEY"]
      : undefined) ??
    (typeof metaEnv?.["VITE_SUPABASE_PUBLISHABLE_KEY"] === "string"
      ? metaEnv["VITE_SUPABASE_PUBLISHABLE_KEY"]
      : undefined);

  const url = rawUrl?.trim();
  const publishableKey = rawPublishableKey?.trim();

  if (!url) {
    throw new Error("Missing VITE_SUPABASE_URL environment variable on server.");
  }

  if (!publishableKey) {
    throw new Error("Missing VITE_SUPABASE_PUBLISHABLE_KEY environment variable on server.");
  }

  return { url, publishableKey };
}

export const RECOVERY_COOKIE_NAME = "finlit_recovery_uid";

export function isHttpsRequest(): boolean {
  try {
    return getRequestProtocol({ xForwardedProto: true }) === "https";
  } catch {
    return typeof process !== "undefined" && process.env["NODE_ENV"] === "production";
  }
}

export function readRecoveryCookieUserId(): string | null {
  try {
    const cookies = getCookies();
    const raw = cookies[RECOVERY_COOKIE_NAME];
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function buildRecoverySetCookieHeader(userId: string | null, isHttps: boolean): string {
  const parts =
    userId && userId.trim().length > 0
      ? [
          `${RECOVERY_COOKIE_NAME}=${encodeURIComponent(userId.trim())}`,
          "Path=/",
          "Max-Age=900",
          "HttpOnly",
          "SameSite=Lax",
        ]
      : [`${RECOVERY_COOKIE_NAME}=`, "Path=/", "Max-Age=0", "HttpOnly", "SameSite=Lax"];

  if (isHttps) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function clearRecoveryCookie(): void {
  try {
    setCookie(
      RECOVERY_COOKIE_NAME,
      "",
      toCookieSerializeOptions(
        { path: "/", httpOnly: true, sameSite: "lax", maxAge: 0 },
        isHttpsRequest(),
      ),
    );
  } catch {
    // Ignore outside server request context.
  }
}

export function toCookieSerializeOptions(
  options: CookieOptions | undefined,
  isHttps: boolean,
): SetCookieOptions {
  const serialized: SetCookieOptions = {
    path: options?.path ?? "/",
    sameSite: options?.sameSite ?? "lax",
    secure: options?.secure ?? isHttps,
  };

  if (options?.domain !== undefined) {
    serialized.domain = options.domain;
  }
  if (options?.encode !== undefined) {
    serialized.encode = options.encode;
  }
  if (options?.expires !== undefined) {
    serialized.expires = options.expires;
  }
  if (options?.httpOnly !== undefined) {
    serialized.httpOnly = options.httpOnly;
  }
  if (options?.maxAge !== undefined) {
    serialized.maxAge = options.maxAge;
  }
  if (options?.partitioned !== undefined) {
    serialized.partitioned = options.partitioned;
  }
  if (options?.priority !== undefined) {
    serialized.priority = options.priority;
  }

  return serialized;
}

/**
 * Creates a per-request Supabase SSR client backed by TanStack Start request/response cookies.
 * Never cache or share instances across HTTP requests.
 */
export function createSupabaseServerClient(): SupabaseClient {
  const { url, publishableKey } = readServerSupabaseEnv();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        const cookies = getCookies();
        return Object.entries(cookies).map(([name, value]) => ({ name, value }));
      },
      setAll(cookiesToSet, headers) {
        const https = isHttpsRequest();
        for (const { name, value, options } of cookiesToSet) {
          setCookie(name, value, toCookieSerializeOptions(options, https));
        }
        for (const [headerName, headerValue] of Object.entries(headers)) {
          setResponseHeader(headerName as ResponseHeaderName, headerValue);
        }
      },
    },
  });
}
