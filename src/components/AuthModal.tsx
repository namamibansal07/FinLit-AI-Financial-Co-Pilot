import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { formatAuthErrorMessage } from "@/lib/auth.errors";
import type { AuthenticatedUser } from "@/lib/auth.types";
import { checkSupabaseBrowserConfigured, getBrowserSupabaseClient } from "@/lib/supabase.browser";

export type AuthModalMode = "signIn" | "signUp";

export type AuthModalStep =
  "signIn" | "signUp" | "forgotEmail" | "forgotSent" | "forgotNewPassword" | "forgotSuccess";

export type AuthModalProps = {
  isOpen: boolean;
  initialMode: AuthModalMode;
  initialStep?: AuthModalStep | undefined;
  initialRecoveryEmail?: string | null | undefined;
  resetKey?: number | undefined;
  onClose: () => void;
  onAuthenticated: (user: AuthenticatedUser) => void;
  onCompleteRecovery?: (() => Promise<void> | void) | undefined;
  onCancelRecovery?: (() => Promise<void> | void) | undefined;
};

type VerificationPendingState = {
  email: string;
  resent: boolean;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export function AuthModal({
  isOpen,
  initialMode,
  initialStep,
  initialRecoveryEmail = null,
  resetKey = 0,
  onClose,
  onAuthenticated,
  onCompleteRecovery,
  onCancelRecovery,
}: AuthModalProps) {
  const [step, setStep] = useState<AuthModalStep>(initialStep ?? initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [recoveryEmail, setRecoveryEmail] = useState(initialRecoveryEmail ?? "");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verificationPending, setVerificationPending] = useState<VerificationPendingState | null>(
    null,
  );

  const clearAuthFields = useCallback(() => {
    setFullName("");
    setEmail("");
    setPassword("");
    setShowPassword(false);
    setRecoveryEmail("");
    setNewPassword("");
    setConfirmPassword("");
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setErrorMessage(null);
    setVerificationPending(null);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearAuthFields();
      return;
    }
    if (initialStep === "forgotNewPassword") {
      clearAuthFields();
      setStep("forgotNewPassword");
      if (initialRecoveryEmail) {
        setRecoveryEmail(initialRecoveryEmail);
      }
      return;
    }
    clearAuthFields();
    setStep(initialMode);
  }, [isOpen, initialMode, initialStep, initialRecoveryEmail, resetKey, clearAuthFields]);

  const handleClose = useCallback(() => {
    if (isSubmitting || isResending) return;
    const isCancellingRecovery = step === "forgotNewPassword";
    clearAuthFields();
    if (isCancellingRecovery) {
      void onCancelRecovery?.();
    }
    onClose();
  }, [isSubmitting, isResending, step, clearAuthFields, onCancelRecovery, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const switchAuthMode = (nextMode: AuthModalMode) => {
    if (isSubmitting || isResending) return;
    const isCancellingRecovery = step === "forgotNewPassword";
    clearAuthFields();
    if (isCancellingRecovery) {
      void onCancelRecovery?.();
    }
    setStep(nextMode);
  };

  const openForgotPassword = () => {
    if (isSubmitting || isResending) return;
    clearAuthFields();
    setStep("forgotEmail");
  };

  const handleAuthSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || (step !== "signIn" && step !== "signUp")) return;

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();

    if (step === "signUp") {
      if (trimmedName.length === 0) {
        setErrorMessage("Please enter your full name.");
        return;
      }
      if (trimmedName.length > 120) {
        setErrorMessage("Full name must be 120 characters or fewer.");
        return;
      }
    }

    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      setErrorMessage("Please enter a valid email address.");
      return;
    }

    if (step === "signUp" && password.length < 8) {
      setErrorMessage("Password must be at least 8 characters long.");
      return;
    }

    if (step === "signIn" && password.length === 0) {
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

      if (step === "signUp") {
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
          setPassword("");
          setShowPassword(false);
          setVerificationPending({ email: trimmedEmail, resent: false });
          return;
        }

        if (data.user) {
          const verifiedUser = mapSupabaseUser(data.user);
          clearAuthFields();
          onAuthenticated(verifiedUser);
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

      const verifiedUser = mapSupabaseUser(data.user);
      clearAuthFields();
      onAuthenticated(verifiedUser);
      onClose();
    } catch (caughtError) {
      setErrorMessage(formatAuthErrorMessage(caughtError, step));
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

  const handleSendRecoveryEmail = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedEmail = recoveryEmail.trim();
    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) {
      setErrorMessage("Please enter a valid registered email address.");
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
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo,
      });

      if (error) {
        setErrorMessage(formatAuthErrorMessage(error, "recoveryRequest"));
        return;
      }

      setRecoveryEmail(trimmedEmail);
      setStep("forgotSent");
    } catch (caughtError) {
      setErrorMessage(formatAuthErrorMessage(caughtError, "recoveryRequest"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdatePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    if (newPassword.length < 8) {
      setErrorMessage("Password must be at least 8 characters long.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage("Passwords do not match. Please enter the same password twice.");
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
      const { error } = await supabase.auth.updateUser({ password: newPassword });

      if (error) {
        setErrorMessage(formatAuthErrorMessage(error, "updatePassword"));
        return;
      }

      await onCompleteRecovery?.();
      setNewPassword("");
      setConfirmPassword("");
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setPassword("");
      setShowPassword(false);
      setStep("forgotSuccess");
    } catch (caughtError) {
      setErrorMessage(formatAuthErrorMessage(caughtError, "updatePassword"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReturnToSignInWithPrefilledEmail = () => {
    const recoveredEmail = recoveryEmail;
    clearAuthFields();
    if (recoveredEmail) {
      setEmail(recoveredEmail);
    }
    setStep("signIn");
  };

  const headerTitle = verificationPending
    ? "Confirm your email"
    : step === "forgotEmail"
      ? "Reset your password"
      : step === "forgotSent"
        ? "Check your email"
        : step === "forgotNewPassword"
          ? "Set a new password"
          : step === "forgotSuccess"
            ? "Password updated"
            : step === "signUp"
              ? "Create your account"
              : "Sign in to your account";

  const headerSubtitle = verificationPending
    ? "Your account has been created, and email verification is required before signing in."
    : step === "forgotEmail"
      ? "Enter your registered email address and we will send you a password recovery link."
      : step === "forgotSent"
        ? "If an account exists for this email address, a password recovery link has been sent."
        : step === "forgotNewPassword"
          ? "Choose a strong new password of at least 8 characters to finish resetting your account."
          : step === "forgotSuccess"
            ? "Your password has been updated. Sign in with your new credentials."
            : "An account will let you save personal investments and goals. You can also explore the sample demo anytime as a guest.";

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
          onClick={handleClose}
          disabled={isSubmitting || isResending}
          aria-label="Close authentication modal"
          className="pill-glass absolute top-4 right-4 grid h-8 w-8 place-items-center rounded-full text-zinc-300"
        >
          <X size={15} />
        </button>

        <div className="pr-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs font-medium text-violet-300">
            <Sparkles size={12} /> Personal portfolio access
          </span>
          <h2 id="auth-modal-title" className="mt-2 text-xl font-semibold text-white">
            {headerTitle}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">{headerSubtitle}</p>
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
                onClick={() => switchAuthMode("signIn")}
                className="pill-primary inline-flex h-10 w-full items-center justify-center rounded-full px-4 text-xs font-semibold"
              >
                Back to sign in
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="inline-flex h-9 w-full items-center justify-center text-xs font-medium text-zinc-400 hover:text-white"
              >
                Explore as guest
              </button>
            </div>
          </div>
        ) : step === "forgotEmail" ? (
          <form
            onSubmit={(event) => void handleSendRecoveryEmail(event)}
            className="mt-5 space-y-4"
            noValidate
          >
            <div>
              <label
                htmlFor="recovery-email"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Registered email address
              </label>
              <div className="relative">
                <Mail
                  size={14}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400"
                />
                <input
                  id="recovery-email"
                  type="email"
                  autoComplete="email"
                  value={recoveryEmail}
                  onChange={(event) => setRecoveryEmail(event.target.value)}
                  disabled={isSubmitting}
                  placeholder="you@example.com"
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
                  <Loader2 size={15} className="animate-spin" /> Sending recovery link...
                </>
              ) : (
                "Send recovery link"
              )}
            </button>

            <button
              type="button"
              onClick={() => switchAuthMode("signIn")}
              disabled={isSubmitting}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white"
            >
              <ArrowLeft size={13} /> Back to sign in
            </button>
          </form>
        ) : step === "forgotSent" ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-4 text-xs leading-relaxed text-emerald-100">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                <div>
                  <p className="font-semibold text-white">Recovery email sent</p>
                  <p className="mt-1 text-emerald-100/90">
                    If <span className="font-semibold text-white">{recoveryEmail}</span> is
                    registered, open the reset link in your email to return to FinLit and set a new
                    password.
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => switchAuthMode("signIn")}
              className="pill-primary inline-flex h-10 w-full items-center justify-center rounded-full px-5 text-sm font-semibold"
            >
              Back to sign in
            </button>

            <button
              type="button"
              onClick={handleClose}
              className="inline-flex h-9 w-full items-center justify-center text-xs font-medium text-zinc-400 hover:text-white"
            >
              Close
            </button>
          </div>
        ) : step === "forgotNewPassword" ? (
          <form
            onSubmit={(event) => void handleUpdatePassword(event)}
            className="mt-5 space-y-4"
            noValidate
          >
            {recoveryEmail && (
              <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-zinc-300">
                Resetting password for{" "}
                <span className="font-semibold text-white">{recoveryEmail}</span>
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="recovery-new-password"
                  className="text-xs font-medium text-zinc-300"
                >
                  New password
                </label>
                <span className="text-xs text-zinc-400">Minimum 8 characters</span>
              </div>
              <div className="relative">
                <Lock
                  size={14}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400"
                />
                <input
                  id="recovery-new-password"
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  disabled={isSubmitting}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-xl border border-white/15 bg-white/[0.04] pr-10 pl-9 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  disabled={isSubmitting}
                  aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                  aria-pressed={showNewPassword}
                  className="absolute top-1/2 right-2.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-zinc-400 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                >
                  {showNewPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="recovery-confirm-password"
                className="mb-1.5 block text-xs font-medium text-zinc-300"
              >
                Confirm new password
              </label>
              <div className="relative">
                <Lock
                  size={14}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400"
                />
                <input
                  id="recovery-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  disabled={isSubmitting}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-xl border border-white/15 bg-white/[0.04] pr-10 pl-9 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  disabled={isSubmitting}
                  aria-label={
                    showConfirmPassword ? "Hide confirm password" : "Show confirm password"
                  }
                  aria-pressed={showConfirmPassword}
                  className="absolute top-1/2 right-2.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-zinc-400 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                >
                  {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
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
                  <Loader2 size={15} className="animate-spin" /> Updating password...
                </>
              ) : (
                "Update password"
              )}
            </button>

            <button
              type="button"
              onClick={() => switchAuthMode("signIn")}
              disabled={isSubmitting}
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white"
            >
              Cancel and return to sign in
            </button>
          </form>
        ) : step === "forgotSuccess" ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-400/25 bg-emerald-400/10 p-4 text-xs leading-relaxed text-emerald-100">
              <div className="flex items-start gap-2.5">
                <ShieldCheck size={17} className="mt-0.5 shrink-0 text-emerald-400" />
                <div>
                  <p className="font-semibold text-white">Password reset complete</p>
                  <p className="mt-1 text-emerald-100/90">
                    {recoveryEmail ? (
                      <>
                        Your password for{" "}
                        <span className="font-semibold text-white">{recoveryEmail}</span> has been
                        updated.
                      </>
                    ) : (
                      "Your password has been updated."
                    )}
                  </p>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleReturnToSignInWithPrefilledEmail}
              className="pill-primary inline-flex h-10 w-full items-center justify-center rounded-full px-5 text-sm font-semibold"
            >
              Return to sign in
            </button>

            <button
              type="button"
              onClick={handleClose}
              className="inline-flex h-9 w-full items-center justify-center text-xs font-medium text-zinc-400 hover:text-white"
            >
              Close
            </button>
          </div>
        ) : (
          <form
            onSubmit={(event) => void handleAuthSubmit(event)}
            className="mt-5 space-y-4"
            noValidate
          >
            <div className="grid grid-cols-2 gap-1.5 rounded-full border border-white/10 bg-white/[0.04] p-1">
              <button
                type="button"
                onClick={() => switchAuthMode("signIn")}
                disabled={isSubmitting}
                aria-pressed={step === "signIn"}
                className={`h-8 rounded-full text-xs font-medium transition ${
                  step === "signIn" ? "bg-white text-black" : "text-zinc-300 hover:text-white"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => switchAuthMode("signUp")}
                disabled={isSubmitting}
                aria-pressed={step === "signUp"}
                className={`h-8 rounded-full text-xs font-medium transition ${
                  step === "signUp" ? "bg-white text-black" : "text-zinc-300 hover:text-white"
                }`}
              >
                Create account
              </button>
            </div>

            {step === "signUp" && (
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
                {step === "signUp" ? (
                  <span className="text-xs text-zinc-400">Minimum 8 characters</span>
                ) : (
                  <button
                    type="button"
                    onClick={openForgotPassword}
                    disabled={isSubmitting}
                    className="text-xs font-medium text-violet-300 transition hover:text-violet-200 disabled:opacity-50"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock
                  size={14}
                  className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400"
                />
                <input
                  id="auth-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={step === "signUp" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={isSubmitting}
                  placeholder="••••••••"
                  className="h-10 w-full rounded-xl border border-white/15 bg-white/[0.04] pr-10 pl-9 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  disabled={isSubmitting}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute top-1/2 right-2.5 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-zinc-400 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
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
                  {step === "signUp" ? "Creating account..." : "Signing in..."}
                </>
              ) : step === "signUp" ? (
                "Create account"
              ) : (
                "Sign in"
              )}
            </button>

            <button
              type="button"
              onClick={handleClose}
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
