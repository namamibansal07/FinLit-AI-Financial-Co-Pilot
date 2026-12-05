import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Lock, Mail, Sparkles, User, X } from "lucide-react";
import { formatAuthErrorMessage } from "@/lib/auth.errors";
import type { AuthenticatedUser } from "@/lib/auth.types";
import { checkSupabaseBrowserConfigured, getBrowserSupabaseClient } from "@/lib/supabase.browser";

export type AuthModalMode = "signIn" | "signUp";

export type AuthModalProps = {
  isOpen: boolean;
  initialMode: AuthModalMode;
  onClose: () => void;
  onAuthenticated: (user: AuthenticatedUser) => void;
};

type VerificationPendingState = {
  email: string;
  resent: boolean;
};

function mapSupabaseUser(user: {
  id: string;
  email?: string | null | undefined;
  email_confirmed_at?: string | null | undefined;
  user_metadata?: Record<string, unknown> | null | undefined;
}): AuthenticatedUser {
  const rawName = user.user_metadata?.["full_name"];
  const fullName = typeof rawName === "string" && rawName.trim().length > 0 ? rawName.trim() : null;
  return {
    id: user.id,
    email: user.email ?? null,
    emailConfirmed: Boolean(user.email_confirmed_at),
    fullName,
  };
}

export function AuthModal({ isOpen, initialMode, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verificationPending, setVerificationPending] = useState<VerificationPendingState | null>(
    null,
  );

  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setErrorMessage(null);
    setVerificationPending(null);
  }, [isOpen, initialMode]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting && !isResending) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, isResending, onClose]);

  if (!isOpen) return null;

  const switchMode = (nextMode: AuthModalMode) => {
    if (isSubmitting || isResending) return;
    setMode(nextMode);
    setErrorMessage(null);
    setVerificationPending(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();

    if (mode === "signUp") {
      if (trimmedName.length === 0) {
        setErrorMessage("Please enter your full name.");
        return;
      }
      if (trimmedName.length > 120) {
        setErrorMessage("Full name must be 120 characters or fewer.");
        return;
      }
    }

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }

    if (mode === "signUp" && password.length < 8) {
      setErrorMessage("Password must be at least 8 characters long.");
      return;
    }

    if (mode === "signIn" && password.length === 0) {
      setErrorMessage("Please enter your password.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      if (!(await checkSupabaseBrowserConfigured())) {
        setErrorMessage("Authentication is not configured in this environment.");
        return;
      }

      const supabase = await getBrowserSupabaseClient();

      if (mode === "signUp") {
        const emailRedirectTo = `${window.location.origin}/auth/callback`;
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: { full_name: trimmedName },
            emailRedirectTo,
          },
        });

        if (error) {
          setErrorMessage(formatAuthErrorMessage(error, "signUp"));
          return;
        }

        // Supabase returns empty identities when email enumeration protection hides duplicate signups.
        if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
          setErrorMessage("An account with this email already exists. Try signing in instead.");
          return;
        }

        if (!data.session) {
          setVerificationPending({ email: trimmedEmail, resent: false });
          return;
        }

        if (data.user) {
          onAuthenticated(mapSupabaseUser(data.user));
          onClose();
        }
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        setErrorMessage(formatAuthErrorMessage(error, "signIn"));
        return;
      }

      if (!data.user) {
        setErrorMessage("Could not verify your account details. Please try again.");
        return;
      }

      onAuthenticated(mapSupabaseUser(data.user));
      onClose();
    } catch (caughtError) {
      setErrorMessage(formatAuthErrorMessage(caughtError, mode));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!verificationPending || isResending) return;

    setIsResending(true);
    setErrorMessage(null);

    try {
      if (!(await checkSupabaseBrowserConfigured())) {
        setErrorMessage("Authentication is not configured in this environment.");
        return;
      }

      const supabase = await getBrowserSupabaseClient();
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: verificationPending.email,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setErrorMessage(formatAuthErrorMessage(error, "resend"));
        return;
      }
      setVerificationPending({ ...verificationPending, resent: true });
    } catch (caughtError) {
      setErrorMessage(formatAuthErrorMessage(caughtError, "resend"));
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="glass-panel relative w-full max-w-md rounded-2xl p-5 sm:p-6">
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting || isResending}
          aria-label="Close authentication modal"
          className="pill-glass absolute top-4 right-4 grid h-8 w-8 place-items-center rounded-full text-zinc-300"
        >
          <X size={15} />
        </button>

        <div className="pr-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium text-violet-300">
            <Sparkles size={12} /> Personal portfolio access
          </span>
          <h2 id="auth-modal-title" className="mt-2 text-xl font-semibold text-white">
            {verificationPending
              ? "Confirm your email"
              : mode === "signUp"
                ? "Create your account"
                : "Sign in to your account"}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            {verificationPending
              ? "Your account has been created, and email verification is required before signing in."
              : "An account will let you save personal investments and goals. You can also explore the sample demo anytime as a guest."}
          </p>
        </div>

        {verificationPending ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-4 text-xs leading-relaxed text-emerald-100">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                <div>
                  <p className="font-semibold text-white">Verification link sent</p>
                  <p className="mt-1 text-emerald-100/90">
                    Check{" "}
                    <span className="font-semibold text-white">{verificationPending.email}</span>{" "}
                    and click the confirmation link to verify your account.
                  </p>
                </div>
              </div>
            </div>

            {verificationPending.resent && (
              <p className="text-xs text-emerald-300">
                A new confirmation email has been requested.
              </p>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {errorMessage}
              </div>
            )}

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  void handleResendConfirmation();
                }}
                disabled={isResending}
                className="pill-glass inline-flex h-10 w-full items-center justify-center gap-2 rounded-full px-4 text-xs font-medium"
              >
                {isResending ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Sending confirmation...
                  </>
                ) : (
                  "Resend confirmation email"
                )}
              </button>
              <button
                type="button"
                onClick={() => switchMode("signIn")}
                className="pill-primary inline-flex h-10 w-full items-center justify-center rounded-full px-4 text-xs font-semibold"
              >
                Back to sign in
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 w-full items-center justify-center text-xs font-medium text-zinc-400 hover:text-white"
              >
                Explore as guest
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(event) => void handleSubmit(event)}
            className="mt-5 space-y-4"
            noValidate
          >
            <div className="grid grid-cols-2 gap-1.5 rounded-full border border-white/10 bg-white/[0.04] p-1">
              <button
                type="button"
                onClick={() => switchMode("signIn")}
                disabled={isSubmitting}
                aria-pressed={mode === "signIn"}
                className={`h-8 rounded-full text-xs font-medium transition ${
                  mode === "signIn" ? "bg-white text-black" : "text-zinc-300 hover:text-white"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => switchMode("signUp")}
                disabled={isSubmitting}
                aria-pressed={mode === "signUp"}
                className={`h-8 rounded-full text-xs font-medium transition ${
                  mode === "signUp" ? "bg-white text-black" : "text-zinc-300 hover:text-white"
                }`}
              >
                Create account
              </button>
            </div>

            {mode === "signUp" && (
              <div>
                <label
                  htmlFor="auth-full-name"
                  className="mb-1.5 block text-xs font-medium text-zinc-300"
                >
                  Full name
                </label>
                <div className="relative">
                  <User
                    size={14}
                    className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400"
                  />
                  <input
                    id="auth-full-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    disabled={isSubmitting}
                    placeholder="Asha Mehta"
                    maxLength={120}
                    className="h-10 w-full rounded-xl border border-white/15 bg-white/[0.04] pr-3 pl-9 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400/60 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Email address
              </label>
              <div className="relative">
                <Mail
                  size={14}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400"
                />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={isSubmitting}
                  placeholder="you@example.com"
                  className="h-10 w-full rounded-xl border border-white/15 bg-white/[0.04] pr-3 pl-9 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400/60 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="auth-password" className="text-xs font-medium text-zinc-300">
                  Password
                </label>
                {mode === "signUp" && (
                  <span className="text-[11px] text-zinc-400">Minimum 8 characters</span>
                )}
              </div>
              <div className="relative">
                <Lock
                  size={14}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400"
                />
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === "signUp" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={isSubmitting}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-xl border border-white/15 bg-white/[0.04] pr-3 pl-9 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400/60 focus:outline-none"
                />
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {errorMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="pill-primary inline-flex h-10 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  {mode === "signUp" ? "Creating account..." : "Signing in..."}
                </>
              ) : mode === "signUp" ? (
                "Create account"
              ) : (
                "Sign in"
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="inline-flex h-9 w-full items-center justify-center text-xs font-medium text-zinc-400 hover:text-white"
            >
              Explore as guest
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
