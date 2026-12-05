import type { EmailOtpType, SupabaseClient } from "@supabase/supabase-js";
import type { AuthSessionState, AuthenticatedUser } from "./auth.types";
import {
  buildRecoverySetCookieHeader,
  clearRecoveryCookie,
  createSupabaseServerClient,
  readRecoveryCookieUserId,
} from "./supabase.server";

export type { AuthSessionState, AuthenticatedUser };

const SUPPORTED_EMAIL_OTP_TYPES = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
] as const;

type VerifiedEmailOtpType = (typeof SUPPORTED_EMAIL_OTP_TYPES)[number];

function mapRawSupabaseUser(user: {
  id: string;
  email?: string | null | undefined;
  email_confirmed_at?: string | null | undefined;
  user_metadata?: Record<string, unknown> | null | undefined;
}): AuthenticatedUser {
  const rawFullName = user.user_metadata?.["full_name"];
  const trimmedFullName =
    typeof rawFullName === "string" && rawFullName.trim().length > 0 ? rawFullName.trim() : null;

  return {
    id: user.id,
    email: user.email ?? null,
    emailConfirmed: Boolean(user.email_confirmed_at),
    fullName: trimmedFullName,
  };
}

/**
 * Validates the current request's Supabase session via `auth.getUser()` and checks whether
 * the session is an active password-recovery session bound to the same user ID.
 */
export async function getAuthSessionState(
  supabaseClient?: SupabaseClient,
  recoveryCookieUserId: string | null = readRecoveryCookieUserId(),
): Promise<AuthSessionState> {
  try {
    const supabase = supabaseClient ?? createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      return { user: null, recoveryEmail: null };
    }

    if (recoveryCookieUserId && recoveryCookieUserId === user.id) {
      return {
        user: null,
        recoveryEmail: user.email ?? "",
      };
    }

    if (recoveryCookieUserId && recoveryCookieUserId !== user.id) {
      clearRecoveryCookie();
    }

    return {
      user: mapRawSupabaseUser(user),
      recoveryEmail: null,
    };
  } catch {
    return { user: null, recoveryEmail: null };
  }
}

/**
 * Validates the current request's Supabase user via `auth.getUser()` (never `getSession()`).
 * Returns `null` when unauthenticated, invalid, or in an unfinished password-recovery session.
 */
export async function getAuthenticatedUser(
  supabaseClient?: SupabaseClient,
): Promise<AuthenticatedUser | null> {
  const state = await getAuthSessionState(supabaseClient);
  return state.user;
}

/**
 * Clears any temporary password-recovery state cookie and signs out ONLY when the active
 * Supabase session is bound to that recovery cookie (never signing out unrelated sessions).
 */
export async function clearRecoverySessionOnServer(
  supabaseClient?: SupabaseClient,
  recoveryCookieUserId: string | null = readRecoveryCookieUserId(),
): Promise<void> {
  clearRecoveryCookie();
  if (!recoveryCookieUserId) {
    return;
  }

  try {
    const supabase = supabaseClient ?? createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (!error && user && user.id === recoveryCookieUserId) {
      await supabase.auth.signOut({ scope: "local" });
    }
  } catch {
    // Ignore transient sign-out failures; the recovery cookie has already been cleared.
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

function buildCallbackRedirect(
  targetPath: string,
  origin: string,
  setCookieHeader?: string | null,
): Response {
  const location = new URL(targetPath, origin).toString();
  const headers = new Headers({
    Location: location,
    "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
    Pragma: "no-cache",
    Expires: "0",
  });
  if (setCookieHeader) {
    headers.append("Set-Cookie", setCookieHeader);
  }
  return new Response(null, {
    status: 302,
    headers,
  });
}

export type AuthCallbackClient = {
  auth: {
    exchangeCodeForSession: (code: string) => Promise<{
      data?: { user?: { id?: string | null } | null; redirectType?: string | null } | null;
      error: unknown;
    }>;
    verifyOtp: (params: { token_hash: string; type: EmailOtpType }) => Promise<{
      data?: { user?: { id?: string | null } | null } | null;
      error: unknown;
    }>;
    getUser?: () => Promise<{
      data?: { user?: { id?: string | null } | null } | null;
      error?: unknown;
    }>;
  };
};

async function resolveVerifiedUserId(
  supabase: AuthCallbackClient,
  candidateUserId: string | null | undefined,
): Promise<string | null> {
  if (typeof candidateUserId === "string" && candidateUserId.trim().length > 0) {
    return candidateUserId.trim();
  }
  if (typeof supabase.auth.getUser === "function") {
    const userResult = await supabase.auth.getUser().catch(() => null);
    const id = userResult?.data?.user?.id;
    if (typeof id === "string" && id.trim().length > 0) {
      return id.trim();
    }
  }
  return null;
}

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
  const isHttps = requestUrl.protocol === "https:";

  if (requestUrl.searchParams.get("error")) {
    return buildCallbackRedirect(
      "/?auth=verification_failed",
      requestUrl.origin,
      buildRecoverySetCookieHeader(null, isHttps),
    );
  }

  const code = requestUrl.searchParams.get("code")?.trim();
  const tokenHash = requestUrl.searchParams.get("token_hash")?.trim();
  const otpType = parseEmailOtpType(requestUrl.searchParams.get("type"));

  if (!code && !(tokenHash && otpType)) {
    return buildCallbackRedirect(
      "/?auth=invalid_callback",
      requestUrl.origin,
      buildRecoverySetCookieHeader(null, isHttps),
    );
  }

  try {
    const supabase = createClientFn();

    if (code) {
      const result = await supabase.auth.exchangeCodeForSession(code);
      if (result.error) {
        return buildCallbackRedirect(
          "/?auth=verification_failed",
          requestUrl.origin,
          buildRecoverySetCookieHeader(null, isHttps),
        );
      }

      const isRecovery = result.data?.redirectType === "recovery" || otpType === "recovery";
      if (isRecovery) {
        const verifiedUserId = await resolveVerifiedUserId(supabase, result.data?.user?.id);
        return buildCallbackRedirect(
          nextPath,
          requestUrl.origin,
          verifiedUserId ? buildRecoverySetCookieHeader(verifiedUserId, isHttps) : null,
        );
      }

      return buildCallbackRedirect(
        nextPath,
        requestUrl.origin,
        buildRecoverySetCookieHeader(null, isHttps),
      );
    }

    if (tokenHash && otpType) {
      const result = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: otpType,
      });
      if (result.error) {
        return buildCallbackRedirect(
          "/?auth=verification_failed",
          requestUrl.origin,
          buildRecoverySetCookieHeader(null, isHttps),
        );
      }

      if (otpType === "recovery") {
        const verifiedUserId = await resolveVerifiedUserId(supabase, result.data?.user?.id);
        return buildCallbackRedirect(
          nextPath,
          requestUrl.origin,
          verifiedUserId ? buildRecoverySetCookieHeader(verifiedUserId, isHttps) : null,
        );
      }

      return buildCallbackRedirect(
        nextPath,
        requestUrl.origin,
        buildRecoverySetCookieHeader(null, isHttps),
      );
    }

    return buildCallbackRedirect(
      "/?auth=invalid_callback",
      requestUrl.origin,
      buildRecoverySetCookieHeader(null, isHttps),
    );
  } catch {
    return buildCallbackRedirect(
      "/?auth=verification_failed",
      requestUrl.origin,
      buildRecoverySetCookieHeader(null, isHttps),
    );
  }
}
