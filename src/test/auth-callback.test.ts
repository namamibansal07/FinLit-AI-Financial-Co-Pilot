import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import {
  type AuthCallbackClient,
  clearRecoverySessionOnServer,
  getAuthSessionState,
  getAuthenticatedUser,
  handleAuthCallbackGet,
  parseEmailOtpType,
  sanitizeNextRedirectPath,
} from "@/lib/auth.server";
import { RECOVERY_COOKIE_NAME, toCookieSerializeOptions } from "@/lib/supabase.server";
import { routeTree } from "@/routeTree.gen";

describe("supabase.server cookie options", () => {
  it("maps cookie options safely under exactOptionalPropertyTypes without dropping defaults", () => {
    expect(toCookieSerializeOptions(undefined, true)).toEqual({
      path: "/",
      sameSite: "lax",
      secure: true,
    });

    expect(
      toCookieSerializeOptions(
        {
          httpOnly: true,
          maxAge: 3600,
          path: "/auth",
          sameSite: "strict",
          secure: false,
        },
        true,
      ),
    ).toEqual({
      httpOnly: true,
      maxAge: 3600,
      path: "/auth",
      sameSite: "strict",
      secure: false,
    });
  });
});

describe("getAuthenticatedUser", () => {
  it("returns sanitized user details from auth.getUser() without exposing tokens", async () => {
    const getUser = vi.fn(async () => ({
      data: {
        user: {
          id: "user_123",
          email: "investor@finlit.example",
          email_confirmed_at: "2026-12-05T06:00:00Z",
          user_metadata: { full_name: "Asha Mehta", internal_secret: "omit" },
        },
      },
      error: null,
    }));

    const fakeClient = { auth: { getUser } } as unknown as SupabaseClient;
    const result = await getAuthenticatedUser(fakeClient);

    expect(getUser).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      id: "user_123",
      email: "investor@finlit.example",
      emailConfirmed: true,
      fullName: "Asha Mehta",
    });
  });

  it("returns null when auth.getUser() fails or has no user", async () => {
    const fakeErrorClient = {
      auth: {
        getUser: vi.fn(async () => ({
          data: { user: null },
          error: { message: "Invalid JWT" },
        })),
      },
    } as unknown as SupabaseClient;

    await expect(getAuthenticatedUser(fakeErrorClient)).resolves.toBeNull();
  });

  it("recognizes bound recovery sessions without leaking user access or unrelated accounts", async () => {
    const recoveryUserClient = {
      auth: {
        getUser: vi.fn(async () => ({
          data: {
            user: {
              id: "user_rec_1",
              email: "rec@finlit.example",
              email_confirmed_at: "2026-12-05T06:00:00Z",
              user_metadata: { full_name: "Rec User" },
            },
          },
          error: null,
        })),
        signOut: vi.fn(async () => ({ error: null })),
      },
    } as unknown as SupabaseClient;

    await expect(getAuthSessionState(recoveryUserClient, "user_rec_1")).resolves.toEqual({
      user: null,
      recoveryEmail: "rec@finlit.example",
    });

    // Different user's recovery cookie must not hijack another user's session.
    await expect(getAuthSessionState(recoveryUserClient, "other_user_id")).resolves.toEqual({
      user: {
        id: "user_rec_1",
        email: "rec@finlit.example",
        emailConfirmed: true,
        fullName: "Rec User",
      },
      recoveryEmail: null,
    });

    // clearRecoverySessionOnServer signs out ONLY when recoveryCookieUserId matches user.id.
    await clearRecoverySessionOnServer(recoveryUserClient, "other_user_id");
    expect(recoveryUserClient.auth.signOut).not.toHaveBeenCalled();

    await clearRecoverySessionOnServer(recoveryUserClient, "user_rec_1");
    expect(recoveryUserClient.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
});

describe("/auth/callback verification and redirect safety", () => {
  it("allows only local relative redirect paths and rejects external or protocol-relative URLs", () => {
    expect(sanitizeNextRedirectPath("/dashboard?tab=goals")).toBe("/dashboard?tab=goals");
    expect(sanitizeNextRedirectPath("https://evil.example/phish")).toBe("/");
    expect(sanitizeNextRedirectPath("//evil.example")).toBe("/");
    expect(sanitizeNextRedirectPath("/\\evil.example")).toBe("/");
    expect(sanitizeNextRedirectPath("/\r\nLocation: https://evil.example")).toBe("/");
    expect(sanitizeNextRedirectPath(null)).toBe("/");
  });

  it("validates supported Supabase email OTP types", () => {
    expect(parseEmailOtpType("signup")).toBe("signup");
    expect(parseEmailOtpType("recovery")).toBe("recovery");
    expect(parseEmailOtpType("email_change")).toBe("email_change");
    expect(parseEmailOtpType("unknown_type")).toBeNull();
    expect(parseEmailOtpType(null)).toBeNull();
  });

  it("exchanges PKCE code for session and redirects safely to validated local next path", async () => {
    const exchangeCodeForSession = vi.fn(async () => ({ error: null }));
    const verifyOtp = vi.fn(async () => ({ error: null }));
    const client: AuthCallbackClient = { auth: { exchangeCodeForSession, verifyOtp } };

    const response = await handleAuthCallbackGet(
      new Request("https://finlit-blond.vercel.app/auth/callback?code=pkce_123&next=/goals"),
      () => client,
    );

    expect(exchangeCodeForSession).toHaveBeenCalledWith("pkce_123");
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("https://finlit-blond.vercel.app/goals");
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  });

  it("verifies token_hash + type OTP links and blocks external next redirects", async () => {
    const exchangeCodeForSession = vi.fn(async () => ({ error: null }));
    const verifyOtp = vi.fn(async () => ({ error: null }));
    const client: AuthCallbackClient = { auth: { exchangeCodeForSession, verifyOtp } };

    const response = await handleAuthCallbackGet(
      new Request(
        "https://finlit-blond.vercel.app/auth/callback?token_hash=tok_abc&type=signup&next=//evil.example",
      ),
      () => client,
    );

    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: "tok_abc", type: "signup" });
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("https://finlit-blond.vercel.app/");
  });

  it("handles missing, invalid, or failed verification parameters without leaking raw errors", async () => {
    const client: AuthCallbackClient = {
      auth: {
        exchangeCodeForSession: vi.fn(async () => ({
          error: { message: "secret token trace expired" },
        })),
        verifyOtp: vi.fn(async () => ({ error: null })),
      },
    };

    const missingRes = await handleAuthCallbackGet(
      new Request("https://finlit-blond.vercel.app/auth/callback"),
      () => client,
    );
    expect(missingRes.status).toBe(302);
    expect(missingRes.headers.get("Location")).toBe(
      "https://finlit-blond.vercel.app/?auth=invalid_callback",
    );

    const failedRes = await handleAuthCallbackGet(
      new Request("https://finlit-blond.vercel.app/auth/callback?code=bad_code"),
      () => client,
    );
    expect(failedRes.status).toBe(302);
    expect(failedRes.headers.get("Location")).toBe(
      "https://finlit-blond.vercel.app/?auth=verification_failed",
    );
    expect(failedRes.headers.get("Location")).not.toContain("secret");
  });

  it("sets HttpOnly recovery cookie for PKCE and OTP recovery links and clears on failure", async () => {
    const pkceRecoveryClient: AuthCallbackClient = {
      auth: {
        exchangeCodeForSession: vi.fn(async () => ({
          data: { user: { id: "u_rec_pkce" }, redirectType: "recovery" },
          error: null,
        })),
        verifyOtp: vi.fn(async () => ({ error: null })),
      },
    };

    const pkceRes = await handleAuthCallbackGet(
      new Request("https://finlit-blond.vercel.app/auth/callback?code=pkce_rec_1&next=/"),
      () => pkceRecoveryClient,
    );
    expect(pkceRes.status).toBe(302);
    expect(pkceRes.headers.get("Location")).toBe("https://finlit-blond.vercel.app/");
    const pkceSetCookie = pkceRes.headers.get("Set-Cookie") ?? "";
    expect(pkceSetCookie).toContain(`${RECOVERY_COOKIE_NAME}=u_rec_pkce`);
    expect(pkceSetCookie).toContain("HttpOnly");
    expect(pkceSetCookie).toContain("SameSite=Lax");
    expect(pkceSetCookie).toContain("Secure");

    const otpRecoveryClient: AuthCallbackClient = {
      auth: {
        exchangeCodeForSession: vi.fn(async () => ({ error: null })),
        verifyOtp: vi.fn(async () => ({
          data: { user: { id: "u_rec_otp" } },
          error: null,
        })),
      },
    };

    const otpRes = await handleAuthCallbackGet(
      new Request("https://finlit-blond.vercel.app/auth/callback?token_hash=tok_rec&type=recovery"),
      () => otpRecoveryClient,
    );
    expect(otpRes.status).toBe(302);
    expect(otpRes.headers.get("Location")).toBe("https://finlit-blond.vercel.app/");
    expect(otpRes.headers.get("Set-Cookie")).toContain(`${RECOVERY_COOKIE_NAME}=u_rec_otp`);

    const expiredRecoveryClient: AuthCallbackClient = {
      auth: {
        exchangeCodeForSession: vi.fn(async () => ({ error: null })),
        verifyOtp: vi.fn(async () => ({ error: { message: "Token has expired" } })),
      },
    };

    const expiredRes = await handleAuthCallbackGet(
      new Request(
        "https://finlit-blond.vercel.app/auth/callback?token_hash=expired_tok&type=recovery",
      ),
      () => expiredRecoveryClient,
    );
    expect(expiredRes.status).toBe(302);
    expect(expiredRes.headers.get("Location")).toBe(
      "https://finlit-blond.vercel.app/?auth=verification_failed",
    );
    expect(expiredRes.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });

  it("includes /auth/callback in the generated route tree", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    const matches = router.matchRoutes("/auth/callback");

    expect(matches.at(-1)?.routeId).toBe("/auth/callback");
  });
});
