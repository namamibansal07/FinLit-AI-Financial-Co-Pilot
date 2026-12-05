import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  signUpMock,
  signInWithPasswordMock,
  signOutMock,
  resendMock,
  resetPasswordForEmailMock,
  updateUserMock,
  getUserMock,
  onAuthStateChangeMock,
  isConfiguredMock,
  askGroqMock,
  clearRecoverySessionMock,
} = vi.hoisted(() => ({
  signUpMock: vi.fn(),
  signInWithPasswordMock: vi.fn(),
  signOutMock: vi.fn(),
  resendMock: vi.fn(),
  resetPasswordForEmailMock: vi.fn(),
  updateUserMock: vi.fn(),
  getUserMock: vi.fn(),
  onAuthStateChangeMock: vi.fn(),
  isConfiguredMock: vi.fn(),
  askGroqMock: vi.fn(),
  clearRecoverySessionMock: vi.fn(),
}));

vi.mock("@/lib/ai.functions", () => ({
  askGroq: askGroqMock,
}));

vi.mock("@/lib/auth.functions", () => ({
  getCurrentSessionUser: vi.fn(async () => null),
  getAuthSessionStateFn: vi.fn(async () => ({ user: null, recoveryEmail: null })),
  clearRecoverySessionFn: clearRecoverySessionMock,
}));

vi.mock("@/lib/supabase.client", () => ({
  isSupabaseBrowserConfigured: isConfiguredMock,
  getSupabaseBrowserClient: () => ({
    auth: {
      signUp: signUpMock,
      signInWithPassword: signInWithPasswordMock,
      signOut: signOutMock,
      resend: resendMock,
      resetPasswordForEmail: resetPasswordForEmailMock,
      updateUser: updateUserMock,
      getUser: getUserMock,
      onAuthStateChange: onAuthStateChangeMock,
    },
  }),
}));

import { FinLitApp } from "@/components/FinLitApp";
import { formatAuthErrorMessage } from "@/lib/auth.errors";

let authListener:
  ((event: string, session?: { user?: { email?: string | null } } | null) => void) | null = null;
const unsubscribeMock = vi.fn();

beforeEach(() => {
  signUpMock.mockReset();
  signInWithPasswordMock.mockReset();
  signOutMock.mockReset();
  resendMock.mockReset();
  resetPasswordForEmailMock.mockReset();
  updateUserMock.mockReset();
  getUserMock.mockReset();
  onAuthStateChangeMock.mockReset();
  isConfiguredMock.mockReset();
  askGroqMock.mockReset();
  clearRecoverySessionMock.mockReset();
  unsubscribeMock.mockReset();
  authListener = null;

  isConfiguredMock.mockReturnValue(true);
  signOutMock.mockResolvedValue({ error: null });
  clearRecoverySessionMock.mockResolvedValue(undefined);
  getUserMock.mockResolvedValue({ data: { user: null }, error: null });
  onAuthStateChangeMock.mockImplementation(
    (cb: (event: string, session?: { user?: { email?: string | null } } | null) => void) => {
      authListener = cb;
      return { data: { subscription: { unsubscribe: unsubscribeMock } } };
    },
  );
});

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

describe("Guest-first FinLit access and Supabase auth UI", () => {
  it("keeps the sample dashboard and SIP flow open to guests without requiring sign-in", async () => {
    render(<FinLitApp />);

    expect(screen.getByText(/Guest demo/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "My Investments" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for HDFC Top 100/i }));
    expect(
      screen.getByRole("heading", {
        name: /Before you change your SIP, let's understand the impact/i,
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("HDFC Top 100 Direct - Growth")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Reduce next month/i }));
    expect(
      screen.getByRole("heading", { name: /Reduce SIP for 1 month · Home down-payment/i }),
    ).toBeInTheDocument();
    expect(askGroqMock).not.toHaveBeenCalled();
  });

  it("handles signup with email confirmation pending and configures /auth/callback redirect", async () => {
    signUpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "u_new",
          email: "asha@finlit.example",
          email_confirmed_at: null,
          identities: [{ id: "id_1" }],
          user_metadata: { full_name: "Asha Mehta" },
        },
        session: null,
      },
      error: null,
    });

    render(<FinLitApp />);
    fireEvent.click(screen.getAllByRole("button", { name: "Create account" })[0]!);

    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Asha Mehta" } });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "asha@finlit.example" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "StrongPass1" } });

    const submitButtons = screen.getAllByRole("button", { name: "Create account" });
    fireEvent.click(submitButtons[submitButtons.length - 1]!);

    await waitFor(() => expect(signUpMock).toHaveBeenCalledTimes(1));
    expect(signUpMock).toHaveBeenCalledWith({
      email: "asha@finlit.example",
      password: "StrongPass1",
      options: {
        data: { full_name: "Asha Mehta" },
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });

    expect(await screen.findByText("Verification link sent")).toBeInTheDocument();
    expect(screen.getByText(/asha@finlit\.example/i)).toBeInTheDocument();
    expect(screen.queryByText(/Verified account/i)).not.toBeInTheDocument();
  });

  it("detects duplicate-email signup cleanly and lets users return to guest mode", async () => {
    signUpMock.mockResolvedValueOnce({
      data: {
        user: {
          id: "u_existing",
          email: "existing@finlit.example",
          identities: [],
        },
        session: null,
      },
      error: null,
    });

    render(<FinLitApp />);
    fireEvent.click(screen.getAllByRole("button", { name: "Create account" })[0]!);

    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Asha Mehta" } });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "existing@finlit.example" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "StrongPass1" } });

    const submitButtons = screen.getAllByRole("button", { name: "Create account" });
    fireEvent.click(submitButtons[submitButtons.length - 1]!);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /account with this email already exists/i,
    );

    fireEvent.click(screen.getByRole("button", { name: "Explore as guest" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(/Guest demo/i)).toBeInTheDocument();
  });

  it("signs in, prevents duplicate in-flight submissions, displays verified user, and signs out cleanly", async () => {
    let resolveSignIn!: (val: unknown) => void;
    signInWithPasswordMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSignIn = resolve;
        }),
    );
    signOutMock.mockResolvedValueOnce({ error: null });

    render(<FinLitApp />);
    fireEvent.click(screen.getAllByRole("button", { name: "Sign in" })[0]!);

    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "asha@finlit.example" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "StrongPass1" } });

    const dialogSubmit = screen
      .getByRole("dialog")
      .querySelector('button[type="submit"]') as HTMLButtonElement;
    fireEvent.click(dialogSubmit);
    expect(dialogSubmit).toBeDisabled();
    fireEvent.click(dialogSubmit);

    await waitFor(() => expect(signInWithPasswordMock).toHaveBeenCalledTimes(1));

    resolveSignIn({
      data: {
        user: {
          id: "u_verified",
          email: "asha@finlit.example",
          email_confirmed_at: "2026-12-05T06:00:00Z",
          user_metadata: { full_name: "Asha Mehta" },
        },
        session: { access_token: "do-not-render" },
      },
      error: null,
    });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("Verified account")).toBeInTheDocument();
    expect(screen.getAllByText("Asha Mehta").length).toBeGreaterThanOrEqual(1);
    expect(document.body.textContent).not.toContain("do-not-render");

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const confirmDialog = screen.getByRole("dialog");
    expect(
      within(confirmDialog).getByRole("heading", { name: "Are you sure you want to sign out?" }),
    ).toBeInTheDocument();
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(signOutMock).not.toHaveBeenCalled();
    expect(screen.getByText("Verified account")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(signOutMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Guest demo/i)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Sign in" })[0]!);
    const reopenedDialog = screen.getByRole("dialog");
    expect(within(reopenedDialog).getByLabelText("Email address")).toHaveValue("");
    expect(within(reopenedDialog).getByLabelText("Password")).toHaveValue("");
    expect(within(reopenedDialog).getByLabelText("Password")).toHaveAttribute("type", "password");
  });

  it("toggles password visibility without changing value and clears fields on close, reopen, and mode switch", () => {
    render(<FinLitApp />);
    fireEvent.click(screen.getAllByRole("button", { name: "Sign in" })[0]!);

    const dialog = screen.getByRole("dialog");
    const emailInput = within(dialog).getByLabelText("Email address");
    const passwordInput = within(dialog).getByLabelText("Password");

    fireEvent.change(emailInput, { target: { value: "asha@finlit.example" } });
    fireEvent.change(passwordInput, { target: { value: "SecretPass9" } });
    expect(passwordInput).toHaveAttribute("type", "password");

    const showButton = within(dialog).getByRole("button", { name: "Show password" });
    fireEvent.click(showButton);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(passwordInput).toHaveValue("SecretPass9");

    const hideButton = within(dialog).getByRole("button", { name: "Hide password" });
    expect(hideButton).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(hideButton);
    expect(passwordInput).toHaveAttribute("type", "password");
    expect(passwordInput).toHaveValue("SecretPass9");

    fireEvent.click(within(dialog).getByRole("button", { name: "Show password" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Create account" }));
    expect(within(dialog).getByLabelText("Full name")).toHaveValue("");
    expect(within(dialog).getByLabelText("Email address")).toHaveValue("");
    expect(within(dialog).getByLabelText("Password")).toHaveValue("");
    expect(within(dialog).getByLabelText("Password")).toHaveAttribute("type", "password");

    fireEvent.change(within(dialog).getByLabelText("Full name"), {
      target: { value: "Asha Mehta" },
    });
    fireEvent.change(within(dialog).getByLabelText("Email address"), {
      target: { value: "asha@finlit.example" },
    });
    fireEvent.change(within(dialog).getByLabelText("Password"), {
      target: { value: "SecretPass9" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Show password" }));
    expect(within(dialog).getByLabelText("Password")).toHaveAttribute("type", "text");

    fireEvent.click(within(dialog).getByRole("button", { name: "Close authentication modal" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getAllByRole("button", { name: "Create account" })[0]!);
    const reopened = screen.getByRole("dialog");
    expect(within(reopened).getByLabelText("Full name")).toHaveValue("");
    expect(within(reopened).getByLabelText("Email address")).toHaveValue("");
    expect(within(reopened).getByLabelText("Password")).toHaveValue("");
    expect(within(reopened).getByLabelText("Password")).toHaveAttribute("type", "password");
  });

  it("cancels sign-out confirmation on Escape without signing out", async () => {
    const initialUser = {
      id: "u_escape",
      email: "escape@finlit.example",
      emailConfirmed: true,
      fullName: "Neha Singh",
    };
    getUserMock.mockResolvedValue({
      data: {
        user: {
          id: "u_escape",
          email: "escape@finlit.example",
          email_confirmed_at: "2026-12-05T06:00:00Z",
          user_metadata: { full_name: "Neha Singh" },
        },
      },
      error: null,
    });

    render(<FinLitApp initialUser={initialUser} />);
    await waitFor(() => expect(getUserMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(
      screen.getByRole("heading", { name: "Are you sure you want to sign out?" }),
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(signOutMock).not.toHaveBeenCalled();
    expect(screen.getByText("Verified account")).toBeInTheDocument();
  });

  it("shows clear validation and Supabase error messages for weak password, invalid credentials, and network errors", async () => {
    signInWithPasswordMock.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { code: "invalid_credentials", message: "Invalid login credentials" },
    });

    render(<FinLitApp />);
    fireEvent.click(screen.getAllByRole("button", { name: "Create account" })[0]!);
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Asha" } });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "asha@finlit.example" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "short" } });

    const dialog = screen.getByRole("dialog");
    fireEvent.click(dialog.querySelector('button[type="submit"]')!);
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 8 characters/i);
    expect(signUpMock).not.toHaveBeenCalled();

    const modeButtons = screen.getAllByRole("button", { name: "Sign in" });
    const tabSignIn = modeButtons.find(
      (btn) => dialog.contains(btn) && btn.getAttribute("type") === "button",
    )!;
    fireEvent.click(tabSignIn);
    expect(screen.getByLabelText("Email address")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: "asha@finlit.example" },
    });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrongpass" } });
    fireEvent.click(dialog.querySelector('button[type="submit"]')!);

    expect(await screen.findByRole("alert")).toHaveTextContent(/Incorrect email or password/i);

    expect(formatAuthErrorMessage(new Error("Failed to fetch"), "signIn")).toMatch(
      /network error/i,
    );
    expect(formatAuthErrorMessage({ code: "weak_password", message: "weak" }, "signUp")).toMatch(
      /stronger password/i,
    );
  });

  it("hydrates SSR initialUser cleanly and resets on SIGNED_OUT auth state event", async () => {
    const initialUser = {
      id: "u_ssr",
      email: "ssr@finlit.example",
      emailConfirmed: true,
      fullName: "Rohan Verma",
    };
    getUserMock.mockResolvedValue({
      data: {
        user: {
          id: "u_ssr",
          email: "ssr@finlit.example",
          email_confirmed_at: "2026-12-05T06:00:00Z",
          user_metadata: { full_name: "Rohan Verma" },
        },
      },
      error: null,
    });

    render(<FinLitApp initialUser={initialUser} />);
    await waitFor(() => expect(getUserMock).toHaveBeenCalledTimes(1));
    expect(screen.getAllByText("Rohan Verma").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Verified account")).toBeInTheDocument();

    act(() => {
      authListener?.("SIGNED_OUT");
    });
    expect(await screen.findByText(/Guest demo/i)).toBeInTheDocument();
  });

  it("displays and clears callback verification failure notice cleanly", async () => {
    window.history.replaceState({}, "", "/?auth=verification_failed");
    render(<FinLitApp />);

    await waitFor(() => expect(getUserMock).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/Email verification link expired or invalid/i)).toBeInTheDocument();
    expect(window.location.search).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Dismiss authentication message" }));
    expect(
      screen.queryByText(/Email verification link expired or invalid/i),
    ).not.toBeInTheDocument();
  });

  it("sends email-link recovery without account enumeration and completes SSR recovery cleanly", async () => {
    let resolveResetEmail!: (val: unknown) => void;
    resetPasswordForEmailMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveResetEmail = resolve;
        }),
    );

    render(<FinLitApp />);
    await waitFor(() => expect(onAuthStateChangeMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getAllByRole("button", { name: "Sign in" })[0]!);
    const dialog = screen.getByRole("dialog");

    fireEvent.click(within(dialog).getByRole("button", { name: "Forgot password?" }));
    expect(
      within(dialog).getByRole("heading", { name: "Reset your password" }),
    ).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("Registered email address"), {
      target: { value: "unregistered@finlit.example" },
    });
    const sendButton = within(dialog).getByRole("button", { name: "Send recovery link" });
    fireEvent.click(sendButton);
    expect(sendButton).toBeDisabled();
    fireEvent.click(sendButton);

    await waitFor(() => expect(resetPasswordForEmailMock).toHaveBeenCalledTimes(1));
    expect(resetPasswordForEmailMock).toHaveBeenCalledWith("unregistered@finlit.example", {
      redirectTo: `${window.location.origin}/auth/callback`,
    });

    resolveResetEmail({ data: {}, error: null });

    expect(
      await within(dialog).findByRole("heading", { name: "Check your email" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/If an account exists for this email address/i),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/6-digit verification code/i)).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it("handles SSR recovery session across refresh, validates new password, cleans up, and prefills Sign In", async () => {
    const recoveredUser = {
      id: "u_recovered",
      email: "meera@finlit.example",
      email_confirmed_at: "2026-12-05T06:00:00Z",
      user_metadata: { full_name: "Meera Nair" },
    };
    getUserMock.mockResolvedValue({ data: { user: recoveredUser }, error: null });
    updateUserMock.mockResolvedValueOnce({ data: { user: recoveredUser }, error: null });

    render(
      <FinLitApp
        initialUser={null}
        initialPortfolio={null}
        initialRecoveryEmail="meera@finlit.example"
      />,
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Set a new password" })).toBeInTheDocument();
    expect(within(dialog).getByText("meera@finlit.example")).toBeInTheDocument();

    // Subsequent auth events during active recovery must not close modal or expose user session.
    act(() => {
      authListener?.("SIGNED_IN", { user: { email: "meera@finlit.example" } });
      authListener?.("TOKEN_REFRESHED", { user: { email: "meera@finlit.example" } });
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByText("Verified account")).not.toBeInTheDocument();
    expect(screen.getByText(/Guest demo/i)).toBeInTheDocument();

    // Password minimum length & mismatch checks.
    fireEvent.change(within(dialog).getByLabelText("New password"), {
      target: { value: "short" },
    });
    fireEvent.change(within(dialog).getByLabelText("Confirm new password"), {
      target: { value: "short" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Update password" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/at least 8 characters/i);
    expect(updateUserMock).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText("New password"), {
      target: { value: "StrongNewPass1" },
    });
    fireEvent.change(within(dialog).getByLabelText("Confirm new password"), {
      target: { value: "DifferentPass1" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Update password" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/Passwords do not match/i);
    expect(updateUserMock).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText("Confirm new password"), {
      target: { value: "StrongNewPass1" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Show new password" }));
    expect(within(dialog).getByLabelText("New password")).toHaveAttribute("type", "text");

    fireEvent.click(within(dialog).getByRole("button", { name: "Update password" }));

    expect(
      await within(dialog).findByRole("heading", { name: "Password updated" }),
    ).toBeInTheDocument();
    expect(updateUserMock).toHaveBeenCalledWith({ password: "StrongNewPass1" });
    expect(clearRecoverySessionMock).toHaveBeenCalledTimes(1);
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });

    fireEvent.click(within(dialog).getByRole("button", { name: "Return to sign in" }));
    expect(
      within(dialog).getByRole("heading", { name: "Sign in to your account" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Email address")).toHaveValue("meera@finlit.example");
    expect(within(dialog).getByLabelText("Password")).toHaveValue("");
    expect(within(dialog).getByLabelText("Password")).toHaveAttribute("type", "password");
  });

  it("handles PASSWORD_RECOVERY event cleanly and cleans up temporary session when cancelled", async () => {
    render(<FinLitApp />);
    await waitFor(() => expect(onAuthStateChangeMock).toHaveBeenCalledTimes(1));

    act(() => {
      authListener?.("PASSWORD_RECOVERY", { user: { email: "event-user@finlit.example" } });
    });

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Set a new password" })).toBeInTheDocument();
    expect(within(dialog).getByText("event-user@finlit.example")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText("New password"), {
      target: { value: "TempPassword1" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel and return to sign in" }));

    await waitFor(() => expect(clearRecoverySessionMock).toHaveBeenCalledTimes(1));
    expect(signOutMock).toHaveBeenCalledWith({ scope: "local" });
    expect(
      await within(dialog).findByRole("heading", { name: "Sign in to your account" }),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Email address")).toHaveValue("");
    expect(within(dialog).getByLabelText("Password")).toHaveValue("");
  });
});
