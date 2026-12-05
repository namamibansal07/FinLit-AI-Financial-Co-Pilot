import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { askGroqMock, submitFeedbackFnMock, getUserPortfolioFnMock } = vi.hoisted(() => ({
  askGroqMock: vi.fn(),
  submitFeedbackFnMock: vi.fn(),
  getUserPortfolioFnMock: vi.fn(),
}));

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
  isSupabaseBrowserConfigured: () => false,
  getSupabaseBrowserClient: () => null,
}));

import { FeedbackSection } from "@/components/FeedbackSection";
import { FinLitApp } from "@/components/FinLitApp";

beforeEach(() => {
  askGroqMock.mockReset();
  submitFeedbackFnMock.mockReset();
  getUserPortfolioFnMock.mockReset();
  getUserPortfolioFnMock.mockResolvedValue({ goals: [], investments: [] });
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
});
