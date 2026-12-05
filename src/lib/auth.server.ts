import type { EmailOtpType, SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "./supabase.server";

export type AuthenticatedUser = {
  id: string;
  email: string | null;
  emailConfirmed: boolean;
  fullName: string | null;
};

const SUPPORTED_EMAIL_OTP_TYPES = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
] as const;

type VerifiedEmailOtpType = (typeof SUPPORTED_EMAIL_OTP_TYPES)[number];

/**
 * Validates the current request's Supabase user via `auth.getUser()` (never `getSession()`).
 * Returns a sanitized user summary or `null` when unauthenticated or invalid.
 */
export async function getAuthenticatedUser(
  supabaseClient?: SupabaseClient,
): Promise<AuthenticatedUser | null> {
  try {
    const supabase = supabaseClient ?? createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return null;
    }

    const rawFullName = user.user_metadata?.["full_name"];
    const trimmedFullName =
      typeof rawFullName === "string" && rawFullName.trim().length > 0 ? rawFullName.trim() : null;

    return {
      id: user.id,
      email: user.email ?? null,
      emailConfirmed: Boolean(user.email_confirmed_at),
      fullName: trimmedFullName,
    };
  } catch {
    return null;
  }
}

export function sanitizeNextRedirectPath(rawNext: string | null | undefined): string {
  if (!rawNext) return "/";
  const trimmed = rawNext.trim();

  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\r\n\0]/.test(trimmed)
  ) {
    return "/";
  }

  try {
    const baseOrigin = "https://finlit.invalid";
    const resolved = new URL(trimmed, baseOrigin);
    if (resolved.origin !== baseOrigin) {
      return "/";
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return "/";
  }
}

export function parseEmailOtpType(rawType: string | null | undefined): VerifiedEmailOtpType | null {
  if (!rawType) return null;
  const candidate = rawType.trim();
  return (SUPPORTED_EMAIL_OTP_TYPES as readonly string[]).includes(candidate)
    ? (candidate as VerifiedEmailOtpType)
    : null;
}

function buildCallbackRedirect(targetPath: string, origin: string): Response {
  const location = new URL(targetPath, origin).toString();
  return new Response(null, {
    status: 302,
    headers: {
      Location: location,
      "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
      Pragma: "no-cache",
      Expires: "0",
    },
  });
}

export type AuthCallbackClient = {
  auth: {
    exchangeCodeForSession: (code: string) => Promise<{ error: unknown }>;
    verifyOtp: (params: { token_hash: string; type: EmailOtpType }) => Promise<{ error: unknown }>;
  };
};

/**
 * Handles Supabase PKCE (`?code=`) and email OTP (`?token_hash=&type=`) verification callbacks,
 * writing session cookies through the SSR cookie adapter and redirecting safely to a local path.
 */
export async function handleAuthCallbackGet(
  request: Request,
  createClientFn: () => AuthCallbackClient = createSupabaseServerClient,
): Promise<Response> {
  const requestUrl = new URL(request.url);
  const nextPath = sanitizeNextRedirectPath(requestUrl.searchParams.get("next"));

  if (requestUrl.searchParams.get("error")) {
    return buildCallbackRedirect("/?auth=verification_failed", requestUrl.origin);
  }

  const code = requestUrl.searchParams.get("code")?.trim();
  const tokenHash = requestUrl.searchParams.get("token_hash")?.trim();
  const otpType = parseEmailOtpType(requestUrl.searchParams.get("type"));

  if (!code && !(tokenHash && otpType)) {
    return buildCallbackRedirect("/?auth=invalid_callback", requestUrl.origin);
  }

  try {
    const supabase = createClientFn();

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        return buildCallbackRedirect("/?auth=verification_failed", requestUrl.origin);
      }
      return buildCallbackRedirect(nextPath, requestUrl.origin);
    }

    if (tokenHash && otpType) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType,
      });
      if (error) {
        return buildCallbackRedirect("/?auth=verification_failed", requestUrl.origin);
      }
      return buildCallbackRedirect(nextPath, requestUrl.origin);
    }

    return buildCallbackRedirect("/?auth=invalid_callback", requestUrl.origin);
  } catch {
    return buildCallbackRedirect("/?auth=verification_failed", requestUrl.origin);
  }
}
