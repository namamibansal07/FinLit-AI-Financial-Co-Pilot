import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  signUpMock,
  signInWithPasswordMock,
  signOutMock,
  resendMock,
  getUserMock,
  onAuthStateChangeMock,
  isConfiguredMock,
  askGroqMock,
} = vi.hoisted(() => ({
  signUpMock: vi.fn(),
  signInWithPasswordMock: vi.fn(),
  signOutMock: vi.fn(),
  resendMock: vi.fn(),
  getUserMock: vi.fn(),
  onAuthStateChangeMock: vi.fn(),
  isConfiguredMock: vi.fn(),
  askGroqMock: vi.fn(),
}));

vi.mock("@/lib/ai.functions", () => ({
  askGroq: askGroqMock,
}));

vi.mock("@/lib/supabase.client", () => ({
  isSupabaseBrowserConfigured: isConfiguredMock,
  getSupabaseBrowserClient: () => ({
    auth: {
      signUp: signUpMock,
      signInWithPassword: signInWithPasswordMock,
      signOut: signOutMock,
      resend: resendMock,
      getUser: getUserMock,
      onAuthStateChange: onAuthStateChangeMock,
    },
  }),
}));

import { FinLitApp } from "@/components/FinLitApp";
import { formatAuthErrorMessage } from "@/lib/auth.errors";

let authListener: ((event: string) => void) | null = null;
const unsubscribeMock = vi.fn();

beforeEach(() => {
  signUpMock.mockReset();
  signInWithPasswordMock.mockReset();
  signOutMock.mockReset();
  resendMock.mockReset();
  getUserMock.mockReset();
  onAuthStateChangeMock.mockReset();
  isConfiguredMock.mockReset();
  askGroqMock.mockReset();
  unsubscribeMock.mockReset();
  authListener = null;

  isConfiguredMock.mockReturnValue(true);
  getUserMock.mockResolvedValue({ data: { user: null }, error: null });
  onAuthStateChangeMock.mockImplementation((cb: (event: string) => void) => {
    authListener = cb;
    return { data: { subscription: { unsubscribe: unsubscribeMock } } };
  });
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
    await waitFor(() => expect(signOutMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Guest demo/i)).toBeInTheDocument();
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
});
