import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  askGroqMock,
  submitFeedbackFnMock,
  getUserPortfolioFnMock,
  signInWithPasswordMock,
  signOutMock,
  getUserMock,
  onAuthStateChangeMock,
  isConfiguredMock,
} = vi.hoisted(() => ({
  askGroqMock: vi.fn(),
  submitFeedbackFnMock: vi.fn(),
  getUserPortfolioFnMock: vi.fn(),
  signInWithPasswordMock: vi.fn(),
  signOutMock: vi.fn(),
  getUserMock: vi.fn(),
  onAuthStateChangeMock: vi.fn(),
  isConfiguredMock: vi.fn(),
}));

let authListener:
  | ((event: string, session?: { user?: { id: string; email?: string | null } } | null) => void)
  | null = null;

vi.mock("@/lib/ai.functions", () => ({
  askGroq: askGroqMock,
}));

vi.mock("@/lib/feedback.functions", () => ({
  submitFeedbackFn: submitFeedbackFnMock,
}));

vi.mock("@/lib/auth.functions", () => ({
  getCurrentSessionUser: vi.fn(async () => null),
  getAuthSessionStateFn: vi.fn(async () => ({ user: null, recoveryEmail: null })),
  clearRecoverySessionFn: vi.fn(async () => {}),
}));

vi.mock("@/lib/portfolio.functions", () => ({
  getUserPortfolioFn: getUserPortfolioFnMock,
  createFinancialGoalFn: vi.fn(),
  createInvestmentFn: vi.fn(),
  deleteFinancialGoalFn: vi.fn(),
  deleteInvestmentFn: vi.fn(),
}));

vi.mock("@/lib/supabase.client", () => ({
  isSupabaseBrowserConfigured: isConfiguredMock,
  getSupabaseBrowserClient: () => ({
    auth: {
      signUp: vi.fn(),
      signInWithPassword: signInWithPasswordMock,
      signOut: signOutMock,
      resend: vi.fn(),
      resetPasswordForEmail: vi.fn(),
      updateUser: vi.fn(),
      getUser: getUserMock,
      onAuthStateChange: onAuthStateChangeMock,
    },
  }),
}));

import { FeedbackSection } from "@/components/FeedbackSection";
import { FinLitApp } from "@/components/FinLitApp";

beforeEach(() => {
  askGroqMock.mockReset();
  submitFeedbackFnMock.mockReset();
  getUserPortfolioFnMock.mockReset();
  signInWithPasswordMock.mockReset();
  signOutMock.mockReset();
  getUserMock.mockReset();
  onAuthStateChangeMock.mockReset();
  isConfiguredMock.mockReset();
  authListener = null;

  isConfiguredMock.mockReturnValue(false);
  getUserPortfolioFnMock.mockResolvedValue({ goals: [], investments: [] });
  signOutMock.mockResolvedValue({ error: null });
  getUserMock.mockResolvedValue({ data: { user: null }, error: null });
  onAuthStateChangeMock.mockImplementation(
    (
      cb: (
        event: string,
        session?: { user?: { id: string; email?: string | null } } | null,
      ) => void,
    ) => {
      authListener = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    },
  );
});

describe("FeedbackSection UI behavior", () => {
  it("renders required heading, categories, optional fields, and no alerts on initial render", () => {
    render(<FeedbackSection />);

    expect(
      screen.getByRole("heading", { name: "Drop your thoughts and share feedback" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/category/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/feedback message/i)).toBeInTheDocument();

    const categoryOptions = Array.from(
      (screen.getByLabelText(/category/i) as HTMLSelectElement).options,
    ).map((opt) => opt.text);
    expect(categoryOptions).toEqual(["General", "Bug report", "Feature request", "Other"]);

    const submitButton = screen.getByRole("button", { name: "Send feedback" });
    expect(submitButton).toBeInTheDocument();
    expect(submitButton.textContent).not.toMatch(/finlit/i);
  });

  it("shows validation alert without calling server function for blank feedback or bad email", async () => {
    submitFeedbackFnMock.mockResolvedValue({ ok: true, error: null });
    render(<FeedbackSection />);

    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/share your feedback/i);
    expect(submitFeedbackFnMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: "invalid-email" } });
    fireEvent.change(screen.getByLabelText(/feedback message/i), {
      target: { value: "Helpful SIP comparison tool." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/valid email/i);
    expect(submitFeedbackFnMock).not.toHaveBeenCalled();
  });

  it("prevents duplicate submissions while in flight, resets fields on success, and displays status", async () => {
    let resolvePending: ((value: { ok: boolean; error: string | null }) => void) | undefined;
    submitFeedbackFnMock.mockImplementation(
      () =>
        new Promise<{ ok: boolean; error: string | null }>((resolve) => {
          resolvePending = resolve;
        }),
    );

    render(<FeedbackSection />);

    const nameInput = screen.getByLabelText(/name/i) as HTMLInputElement;
    const emailInput = screen.getByLabelText(/email/i) as HTMLInputElement;
    const categorySelect = screen.getByLabelText(/category/i) as HTMLSelectElement;
    const messageInput = screen.getByLabelText(/feedback message/i) as HTMLTextAreaElement;

    fireEvent.change(nameInput, { target: { value: "Rohan" } });
    fireEvent.change(emailInput, { target: { value: "rohan@example.com" } });
    fireEvent.change(categorySelect, { target: { value: "bug" } });
    fireEvent.change(messageInput, {
      target: { value: "Tooltip alignment on narrow mobile screens needs tuning." },
    });

    const submitBtn = screen.getByRole("button", { name: "Send feedback" });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(submitFeedbackFnMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /sending feedback/i })).toBeDisabled();

    resolvePending?.({ ok: true, error: null });

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Thank you! Your feedback has been sent.",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(nameInput.value).toBe("");
    expect(emailInput.value).toBe("");
    expect(categorySelect.value).toBe("general");
    expect(messageInput.value).toBe("");
  });

  it("displays friendly failure message cleanly without losing typed feedback", async () => {
    submitFeedbackFnMock.mockResolvedValueOnce({
      ok: false,
      error: "Unable to send feedback right now. Please try again later.",
    });

    render(<FeedbackSection />);

    const messageInput = screen.getByLabelText(/feedback message/i) as HTMLTextAreaElement;
    fireEvent.change(messageInput, {
      target: { value: "Please keep my message if sending fails." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to send feedback right now. Please try again later.",
    );
    expect(messageInput.value).toBe("Please keep my message if sending fails.");
  });
});

describe("FinLitApp guest and signed-in feedback placement", () => {
  it("renders FeedbackSection for guest users below main content with no alert on mount", () => {
    render(<FinLitApp initialUser={null} initialPortfolio={null} />);

    expect(screen.getByText(/guest demo/i)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Drop your thoughts and share feedback" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /FinLit/i })).toHaveLength(1);
  });

  it("renders FeedbackSection for signed-in users and delivers feedback through submitFeedbackFn", async () => {
    submitFeedbackFnMock.mockResolvedValueOnce({ ok: true, error: null });

    render(
      <FinLitApp
        initialUser={{
          id: "user-123",
          email: "investor@example.com",
          emailConfirmed: true,
          fullName: "Neha Kapoor",
        }}
        initialPortfolio={{ goals: [], investments: [] }}
      />,
    );

    expect(screen.getByText(/Your personal portfolio & goals are active\./i)).toBeInTheDocument();
    expect(screen.getAllByText(/Neha Kapoor/).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole("heading", { name: "Drop your thoughts and share feedback" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/category/i), {
      target: { value: "feature" },
    });
    fireEvent.change(screen.getByLabelText(/feedback message/i), {
      target: { value: "Love tracking my personal SIP goals here!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));

    await waitFor(() => {
      expect(submitFeedbackFnMock).toHaveBeenCalledWith({
        data: {
          name: "",
          email: "",
          category: "feature",
          message: "Love tracking my personal SIP goals here!",
          website: "",
        },
      });
    });

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Thank you! Your feedback has been sent.",
    );
  });

  it("clears draft, error, and success feedback state when a guest signs in", async () => {
    isConfiguredMock.mockReturnValue(true);
    const signedInUser = {
      id: "user-signin-1",
      email: "asha@example.com",
      email_confirmed_at: "2026-01-01T00:00:00Z",
      user_metadata: { full_name: "Asha Mehta" },
    };

    signInWithPasswordMock.mockImplementation(async () => {
      getUserMock.mockResolvedValue({ data: { user: signedInUser }, error: null });
      return { data: { user: signedInUser }, error: null };
    });
    submitFeedbackFnMock.mockResolvedValueOnce({ ok: true, error: null });

    render(<FinLitApp initialUser={null} initialPortfolio={null} />);

    // Guest submits feedback to produce a success status banner, then fills a new draft + validation alert.
    fireEvent.change(screen.getByLabelText(/feedback message/i), {
      target: { value: "Guest feedback message before sign-in." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Thank you! Your feedback has been sent.",
    );

    fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: "Guest Name" } });
    fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: "bad-email" } });
    fireEvent.change(screen.getByLabelText(/category/i), { target: { value: "bug" } });
    fireEvent.change(screen.getByLabelText(/feedback message/i), {
      target: { value: "Draft typed while guest." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/valid email/i);

    // Sign in through AuthModal
    fireEvent.click(screen.getAllByRole("button", { name: /sign in/i })[0]!);
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/email address/i), {
      target: { value: "asha@example.com" },
    });
    fireEvent.change(within(dialog).getByLabelText(/^password$/i), {
      target: { value: "Password123!" },
    });
    const submitSignInBtn = within(dialog)
      .getAllByRole("button", { name: /^sign in$/i })
      .find((button) => (button as HTMLButtonElement).type === "submit")!;
    fireEvent.click(submitSignInBtn);

    await waitFor(() => {
      expect(screen.getByText(/Your personal portfolio & goals are active\./i)).toBeInTheDocument();
    });

    expect((screen.getByLabelText(/^name/i) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/^email/i) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/category/i) as HTMLSelectElement).value).toBe("general");
    expect((screen.getByLabelText(/feedback message/i) as HTMLTextAreaElement).value).toBe("");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Feedback remains functional after signing in
    submitFeedbackFnMock.mockResolvedValueOnce({ ok: true, error: null });
    fireEvent.change(screen.getByLabelText(/feedback message/i), {
      target: { value: "Signed-in feedback works cleanly." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Thank you! Your feedback has been sent.",
    );
  });

  it("preserves feedback draft when sign-out is cancelled and clears all feedback state on confirmed sign-out", async () => {
    isConfiguredMock.mockReturnValue(true);
    const userA = {
      id: "user-a",
      email: "usera@example.com",
      email_confirmed_at: "2026-01-01T00:00:00Z",
      user_metadata: { full_name: "User Alpha" },
    };
    getUserMock.mockResolvedValue({ data: { user: userA }, error: null });

    render(
      <FinLitApp
        initialUser={{
          id: "user-a",
          email: "usera@example.com",
          emailConfirmed: true,
          fullName: "User Alpha",
        }}
        initialPortfolio={{ goals: [], investments: [] }}
      />,
    );

    fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: "Alpha" } });
    fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: "alpha@example.com" } });
    fireEvent.change(screen.getByLabelText(/category/i), { target: { value: "feature" } });
    fireEvent.change(screen.getByLabelText(/feedback message/i), {
      target: { value: "My unsent draft before sign-out check." },
    });

    // Open sign-out confirmation and cancel: draft must stay intact
    fireEvent.click(screen.getByRole("button", { name: /sign out/i }));
    const signOutDialog = screen.getByRole("dialog");
    expect(
      within(signOutDialog).getByRole("heading", { name: /are you sure you want to sign out/i }),
    ).toBeInTheDocument();
    fireEvent.click(within(signOutDialog).getByRole("button", { name: /cancel/i }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect((screen.getByLabelText(/^name/i) as HTMLInputElement).value).toBe("Alpha");
    expect((screen.getByLabelText(/^email/i) as HTMLInputElement).value).toBe("alpha@example.com");
    expect((screen.getByLabelText(/category/i) as HTMLSelectElement).value).toBe("feature");
    expect((screen.getByLabelText(/feedback message/i) as HTMLTextAreaElement).value).toBe(
      "My unsent draft before sign-out check.",
    );

    // Confirm sign-out: draft is discarded immediately while sign-out is still pending and stays blank in guest mode
    let resolveSignOut: ((value: { error: null }) => void) | undefined;
    signOutMock.mockImplementationOnce(
      () =>
        new Promise<{ error: null }>((resolve) => {
          resolveSignOut = resolve;
        }),
    );
    getUserMock.mockResolvedValue({ data: { user: null }, error: null });

    fireEvent.click(screen.getByRole("button", { name: /sign out/i }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: /^sign out$/i }),
    );

    expect((screen.getByLabelText(/^name/i) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/^email/i) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/category/i) as HTMLSelectElement).value).toBe("general");
    expect((screen.getByLabelText(/feedback message/i) as HTMLTextAreaElement).value).toBe("");

    await act(async () => {
      resolveSignOut?.({ error: null });
    });

    await waitFor(() => {
      expect(screen.getByText(/guest demo/i)).toBeInTheDocument();
    });

    const guestNameInput = screen.getByLabelText(/^name/i) as HTMLInputElement;
    const guestEmailInput = screen.getByLabelText(/^email/i) as HTMLInputElement;
    expect(guestNameInput.value).toBe("");
    expect(guestEmailInput.value).toBe("");
    expect(guestNameInput).toHaveAttribute("autocomplete", "off");
    expect(guestEmailInput).toHaveAttribute("autocomplete", "off");
    expect(guestNameInput.form).toHaveAttribute("autocomplete", "off");
    expect((screen.getByLabelText(/category/i) as HTMLSelectElement).value).toBe("general");
    expect((screen.getByLabelText(/feedback message/i) as HTMLTextAreaElement).value).toBe("");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Feedback remains usable in guest mode
    submitFeedbackFnMock.mockResolvedValueOnce({ ok: true, error: null });
    fireEvent.change(screen.getByLabelText(/feedback message/i), {
      target: { value: "Guest feedback after sign-out works." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Thank you! Your feedback has been sent.",
    );
  });

  it("clears previous user feedback state when switching directly between two authenticated users", async () => {
    isConfiguredMock.mockReturnValue(true);
    const userA = {
      id: "user-1",
      email: "first@example.com",
      email_confirmed_at: "2026-01-01T00:00:00Z",
      user_metadata: { full_name: "First Investor" },
    };
    const userB = {
      id: "user-2",
      email: "second@example.com",
      email_confirmed_at: "2026-01-01T00:00:00Z",
      user_metadata: { full_name: "Second Investor" },
    };
    getUserMock.mockResolvedValue({ data: { user: userA }, error: null });

    render(
      <FinLitApp
        initialUser={{
          id: userA.id,
          email: userA.email,
          emailConfirmed: true,
          fullName: "First Investor",
        }}
        initialPortfolio={{ goals: [], investments: [] }}
      />,
    );

    submitFeedbackFnMock.mockResolvedValueOnce({ ok: true, error: null });
    fireEvent.change(screen.getByLabelText(/feedback message/i), {
      target: { value: "User A submitted message." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Thank you! Your feedback has been sent.",
    );

    fireEvent.change(screen.getByLabelText(/^name/i), { target: { value: "First Investor" } });
    fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: "first@example.com" } });
    fireEvent.change(screen.getByLabelText(/category/i), { target: { value: "other" } });
    fireEvent.change(screen.getByLabelText(/feedback message/i), {
      target: { value: "User A second draft." },
    });

    getUserMock.mockResolvedValue({ data: { user: userB }, error: null });
    await act(async () => {
      authListener?.("SIGNED_IN", { user: { id: userB.id, email: userB.email } });
    });

    await waitFor(() => {
      expect(screen.getAllByText(/Second Investor/).length).toBeGreaterThanOrEqual(1);
    });

    expect((screen.getByLabelText(/^name/i) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/^email/i) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/category/i) as HTMLSelectElement).value).toBe("general");
    expect((screen.getByLabelText(/feedback message/i) as HTMLTextAreaElement).value).toBe("");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores stale in-flight feedback completion if auth transition unmounts the previous form", async () => {
    isConfiguredMock.mockReturnValue(true);
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const signedInUser = {
      id: "user-inflight-1",
      email: "next@example.com",
      email_confirmed_at: "2026-01-01T00:00:00Z",
      user_metadata: { full_name: "Next User" },
    };

    let resolvePending: ((value: { ok: boolean; error: string | null }) => void) | undefined;
    submitFeedbackFnMock.mockImplementationOnce(
      () =>
        new Promise<{ ok: boolean; error: string | null }>((resolve) => {
          resolvePending = resolve;
        }),
    );

    render(<FinLitApp initialUser={null} initialPortfolio={null} />);

    fireEvent.change(screen.getByLabelText(/feedback message/i), {
      target: { value: "In-flight guest submission before auth switch." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(submitFeedbackFnMock).toHaveBeenCalledTimes(1);

    getUserMock.mockResolvedValue({ data: { user: signedInUser }, error: null });
    await act(async () => {
      authListener?.("SIGNED_IN", { user: { id: signedInUser.id, email: signedInUser.email } });
    });

    await waitFor(() => {
      expect(screen.getAllByText(/Next User/).length).toBeGreaterThanOrEqual(1);
    });

    // Resolving guest's in-flight request after unmount must not update the new user's form or warn
    await act(async () => {
      resolvePending?.({ ok: true, error: null });
    });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect((screen.getByLabelText(/feedback message/i) as HTMLTextAreaElement).value).toBe("");
    expect(consoleErrorSpy).not.toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});
