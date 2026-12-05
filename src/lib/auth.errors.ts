/**
 * Maps Supabase Auth errors into clear, safe user-facing messages without exposing
 * tokens or raw internal diagnostics.
 */
export type AuthErrorContext =
  "signIn" | "signUp" | "signOut" | "resend" | "recoveryRequest" | "updatePassword";

export function formatAuthErrorMessage(error: unknown, context: AuthErrorContext): string {
  if (error == null) {
    return "Authentication request failed. Please try again.";
  }

  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === "object" && "message" in error && typeof error.message === "string"
        ? error.message
        : typeof error === "string"
          ? error
          : "";
  const rawCode =
    typeof error === "object" && "code" in error && typeof error.code === "string"
      ? error.code
      : "";
  const status =
    typeof error === "object" && "status" in error && typeof error.status === "number"
      ? error.status
      : undefined;

  const lowerMsg = rawMessage.toLowerCase();
  const lowerCode = rawCode.toLowerCase();

  if (
    lowerMsg.includes("failed to fetch") ||
    lowerMsg.includes("network") ||
    lowerMsg.includes("fetch failed")
  ) {
    return "Network error while contacting authentication service. Please check your connection and try again.";
  }

  if (
    status === 429 ||
    lowerCode === "over_request_rate_limit" ||
    lowerCode === "over_email_send_rate_limit" ||
    lowerMsg.includes("rate limit")
  ) {
    return "Too many authentication attempts. Please wait a moment and try again.";
  }

  if (
    lowerCode === "user_already_exists" ||
    lowerCode === "email_exists" ||
    lowerMsg.includes("already registered") ||
    lowerMsg.includes("already exists")
  ) {
    return "An account with this email already exists. Try signing in instead.";
  }

  if (
    lowerCode === "otp_expired" ||
    lowerMsg.includes("otp expired") ||
    lowerMsg.includes("token has expired") ||
    lowerMsg.includes("expired")
  ) {
    return "This recovery or verification link has expired. Please request a new one.";
  }

  if (
    lowerCode === "otp_disabled" ||
    lowerCode === "flow_state_not_found" ||
    lowerMsg.includes("invalid otp") ||
    lowerMsg.includes("token is invalid") ||
    lowerMsg.includes("invalid token")
  ) {
    return "This verification link is invalid or has already been used. Please request a new one.";
  }

  if (
    lowerCode === "same_password" ||
    lowerMsg.includes("different from the old password") ||
    lowerMsg.includes("same password")
  ) {
    return "Please choose a new password that is different from your current password.";
  }

  if (
    lowerCode === "weak_password" ||
    (lowerMsg.includes("password") &&
      (lowerMsg.includes("weak") ||
        lowerMsg.includes("at least") ||
        lowerMsg.includes("character")))
  ) {
    return "Please choose a stronger password (at least 8 characters with letters and numbers).";
  }

  if (lowerCode === "email_not_confirmed" || lowerMsg.includes("email not confirmed")) {
    return "Please verify your email address first using the confirmation link sent to your inbox.";
  }

  if (
    lowerCode === "invalid_credentials" ||
    lowerMsg.includes("invalid login credentials") ||
    lowerMsg.includes("invalid email or password")
  ) {
    return "Incorrect email or password. Please check your details and try again.";
  }

  if (lowerCode === "validation_failed" || lowerMsg.includes("invalid format")) {
    return "Please enter a valid email address and password.";
  }

  if (context === "signOut") {
    return "Could not sign out cleanly. Please refresh and try again.";
  }
  if (context === "resend") {
    return "Unable to resend verification email right now. Please try again shortly.";
  }
  if (context === "recoveryRequest") {
    return "Unable to send a recovery email right now. Please try again shortly.";
  }
  if (context === "updatePassword") {
    return "Could not update your password right now. Please try again.";
  }

  return "Authentication could not be completed right now. Please try again.";
}
