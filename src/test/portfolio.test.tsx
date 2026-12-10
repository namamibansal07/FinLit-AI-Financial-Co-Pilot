import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  askGroqMock,
  getUserPortfolioMock,
  createFinancialGoalMock,
  createInvestmentMock,
  deleteFinancialGoalMock,
  deleteInvestmentMock,
  supabaseAuthGetUserMock,
  supabaseOnAuthStateChangeMock,
  supabaseSignOutMock,
  isConfiguredMock,
  serverCreateClientMock,
  serverGetAuthenticatedUserMock,
} = vi.hoisted(() => ({
  askGroqMock: vi.fn(),
  getUserPortfolioMock: vi.fn(),
  createFinancialGoalMock: vi.fn(),
  createInvestmentMock: vi.fn(),
  deleteFinancialGoalMock: vi.fn(),
  deleteInvestmentMock: vi.fn(),
  supabaseAuthGetUserMock: vi.fn(),
  supabaseOnAuthStateChangeMock: vi.fn(),
  supabaseSignOutMock: vi.fn(),
  isConfiguredMock: vi.fn(),
  serverCreateClientMock: vi.fn(),
  serverGetAuthenticatedUserMock: vi.fn(),
}));

vi.mock("@/lib/ai.functions", () => ({
  askGroq: askGroqMock,
}));

vi.mock("@/lib/portfolio.functions", () => ({
  getUserPortfolioFn: getUserPortfolioMock,
  createFinancialGoalFn: createFinancialGoalMock,
  createInvestmentFn: createInvestmentMock,
  deleteFinancialGoalFn: deleteFinancialGoalMock,
  deleteInvestmentFn: deleteInvestmentMock,
}));

vi.mock("@/lib/supabase.client", () => ({
  isSupabaseBrowserConfigured: isConfiguredMock,
  getSupabaseBrowserClient: () => ({
    auth: {
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: supabaseSignOutMock,
      resend: vi.fn(),
      getUser: supabaseAuthGetUserMock,
      onAuthStateChange: supabaseOnAuthStateChangeMock,
    },
  }),
}));

vi.mock("@/lib/supabase.server", () => ({
  createSupabaseServerClient: serverCreateClientMock,
}));

vi.mock("@/lib/auth.server", () => ({
  getAuthenticatedUser: serverGetAuthenticatedUserMock,
}));

import { FinLitApp } from "@/components/FinLitApp";
import type { AuthenticatedUser } from "@/lib/auth.types";
import { FUNDS } from "@/lib/funds";
import {
  createFinancialGoalForUser,
  createInvestmentForUser,
  getUserPortfolioForCurrentUser,
} from "@/lib/portfolio.server";
import {
  type FinancialGoal,
  type InvestmentRecord,
  type UserPortfolio,
  buildCombinedGoalContext,
  createFinancialGoalSchema,
  createInvestmentSchema,
  summarizePortfolioGoals,
} from "@/lib/portfolio.types";
import { inr } from "@/lib/funds";
import { simulateSipScenario } from "@/lib/sip-engine";
import { Route as IndexRoute } from "@/routes/index";

const VERIFIED_USER: AuthenticatedUser = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "meera@finlit.example",
  emailConfirmed: true,
  fullName: "Meera Nair",
};

const SECOND_USER: AuthenticatedUser = {
  id: "22222222-2222-4222-8222-222222222222",
  email: "kabir@finlit.example",
  emailConfirmed: true,
  fullName: "Kabir Rao",
};

const GOAL_HOUSE_UUID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const GOAL_RETIRE_UUID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const INV_1_UUID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const INV_2_UUID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

function makeGoal(overrides: Partial<FinancialGoal> = {}): FinancialGoal {
  return {
    id: GOAL_HOUSE_UUID,
    userId: VERIFIED_USER.id,
    name: "Emergency Reserve",
    targetCorpus: 600_000,
    durationMonths: 60,
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

function makeInvestment(overrides: Partial<InvestmentRecord> = {}): InvestmentRecord {
  return {
    id: INV_1_UUID,
    userId: VERIFIED_USER.id,
    goalId: GOAL_HOUSE_UUID,
    fundName: "Personal Nifty 50 Index",
    amfiCode: "120716",
    category: "Index Fund",
    riskLevel: "Moderate",
    currentValue: 180_000,
    investedAmount: 150_000,
    monthlySip: 10_000,
    sipDay: 5,
    createdAt: "2026-12-01T10:05:00Z",
    updatedAt: "2026-12-01T10:05:00Z",
    ...overrides,
  };
}

let authListener: ((event: string) => void) | null = null;

function mockSignedInBrowserUser(targetUser: AuthenticatedUser) {
  supabaseAuthGetUserMock.mockResolvedValue({
    data: {
      user: {
        id: targetUser.id,
        email: targetUser.email,
        email_confirmed_at: targetUser.emailConfirmed ? "2026-12-05T06:00:00Z" : null,
        user_metadata: { full_name: targetUser.fullName },
      },
    },
    error: null,
  });
}

beforeEach(() => {
  askGroqMock.mockReset();
  getUserPortfolioMock.mockReset();
  createFinancialGoalMock.mockReset();
  createInvestmentMock.mockReset();
  deleteFinancialGoalMock.mockReset();
  deleteInvestmentMock.mockReset();
  supabaseAuthGetUserMock.mockReset();
  supabaseOnAuthStateChangeMock.mockReset();
  supabaseSignOutMock.mockReset();
  isConfiguredMock.mockReset();
  serverCreateClientMock.mockReset();
  serverGetAuthenticatedUserMock.mockReset();
  authListener = null;

  isConfiguredMock.mockReturnValue(true);
  supabaseAuthGetUserMock.mockResolvedValue({ data: { user: null }, error: null });
  supabaseSignOutMock.mockResolvedValue({ error: null });
  supabaseOnAuthStateChangeMock.mockImplementation((cb: (event: string) => void) => {
    authListener = cb;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
});

describe("FinLit Phase 2 Stage 1 personal portfolio & onboarding", () => {
  it("preserves guest sample dashboard, 4 scenarios, and AI Co-Pilot when signed out", async () => {
    render(<FinLitApp />);

    expect(screen.getByText(/Guest demo/i)).toBeInTheDocument();
    for (const sampleFund of FUNDS) {
      expect(
        screen.getByRole("button", { name: new RegExp(`Pause SIP for ${sampleFund.name}`, "i") }),
      ).toBeInTheDocument();
    }
    expect(getUserPortfolioMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for HDFC Top 100/i }));
    fireEvent.click(screen.getByRole("button", { name: /Skip this instalment/i }));

    askGroqMock.mockResolvedValueOnce({ text: "Sample explanation.", error: null });
    fireEvent.click(screen.getByRole("button", { name: /Explain this decision/i }));
    await waitFor(() => expect(askGroqMock).toHaveBeenCalledTimes(1));
  });

  it("shows loading state while fetching personal portfolio and renders empty onboarding without sample FUNDS", async () => {
    let resolvePortfolio!: (value: UserPortfolio) => void;
    getUserPortfolioMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePortfolio = resolve;
        }),
    );
    supabaseAuthGetUserMock.mockResolvedValue({
      data: {
        user: {
          id: VERIFIED_USER.id,
          email: VERIFIED_USER.email,
          email_confirmed_at: "2026-12-05T06:00:00Z",
          user_metadata: { full_name: VERIFIED_USER.fullName },
        },
      },
      error: null,
    });

    render(<FinLitApp initialUser={VERIFIED_USER} />);

    expect(screen.getByText(/Loading your personal portfolio/i)).toBeInTheDocument();
    expect(screen.queryByText(/HDFC Top 100/i)).not.toBeInTheDocument();

    resolvePortfolio({ goals: [], investments: [] });

    expect(
      await screen.findByRole("heading", { name: "Start your finance journey." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Add your investments and financial goals to unlock personalised insights."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add your first investment/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Create a financial goal/i })).toBeInTheDocument();
    expect(screen.queryByText(/HDFC Top 100/i)).not.toBeInTheDocument();
  });

  it("validates and creates a financial goal, showing saved goals even when investments are still empty", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    const emptyPortfolio: UserPortfolio = { goals: [], investments: [] };
    const createdGoal = makeGoal({
      name: "Child Education",
      targetCorpus: 1_200_000,
      durationMonths: 72,
    });
    const withGoalPortfolio: UserPortfolio = { goals: [createdGoal], investments: [] };

    getUserPortfolioMock.mockResolvedValueOnce(withGoalPortfolio);
    createFinancialGoalMock.mockResolvedValueOnce({ data: createdGoal, error: null });

    render(<FinLitApp initialUser={VERIFIED_USER} initialPortfolio={emptyPortfolio} />);

    fireEvent.click(screen.getByRole("button", { name: /Create a financial goal/i }));
    const dialog = screen.getByRole("dialog");

    fireEvent.change(within(dialog).getByLabelText(/Target amount/i), { target: { value: "0" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Save financial goal/i }));
    expect(within(dialog).getByText(/Goal name is required/i)).toBeInTheDocument();
    expect(createFinancialGoalMock).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Goal name/i), {
      target: { value: "Child Education" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Target amount/i), {
      target: { value: "1200000" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Duration/i), { target: { value: "72" } });

    fireEvent.click(within(dialog).getByRole("button", { name: /Save financial goal/i }));

    await waitFor(() =>
      expect(createFinancialGoalMock).toHaveBeenCalledWith({
        data: {
          name: "Child Education",
          targetCorpus: 1_200_000,
          durationMonths: 72,
        },
      }),
    );

    expect(await screen.findByText(/Your Financial Goals \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText("Child Education")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Start your finance journey." }),
    ).toBeInTheDocument();
  });

  it("creates an investment, transitions to personal dashboard, computes personal SIP projections, and enables Personal AI Co-Pilot", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    const goal = makeGoal({
      id: GOAL_HOUSE_UUID,
      name: "Home Corpus",
      targetCorpus: 900_000,
      durationMonths: 60,
    });
    const savedInvestment = makeInvestment({
      id: INV_1_UUID,
      goalId: goal.id,
      fundName: "Personal Flexi Growth",
      currentValue: 200_000,
      investedAmount: 160_000,
      monthlySip: 8_000,
      sipDay: 10,
    });

    getUserPortfolioMock.mockResolvedValueOnce({ goals: [goal], investments: [savedInvestment] });
    createInvestmentMock.mockResolvedValueOnce({ data: savedInvestment, error: null });

    render(
      <FinLitApp
        initialUser={VERIFIED_USER}
        initialPortfolio={{ goals: [goal], investments: [] }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Add your first investment/i }));
    const dialog = screen.getByRole("dialog");

    fireEvent.change(within(dialog).getByLabelText(/Current value/i), { target: { value: "-5" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Save investment/i }));
    expect(within(dialog).getByText(/Fund or investment name is required/i)).toBeInTheDocument();
    expect(createInvestmentMock).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText(/Fund or investment name/i), {
      target: { value: "Personal Flexi Growth" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Current value/i), {
      target: { value: "200000" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Invested amount/i), {
      target: { value: "160000" },
    });
    fireEvent.change(within(dialog).getByLabelText(/Monthly SIP/i), { target: { value: "8000" } });
    fireEvent.change(within(dialog).getByLabelText(/Linked financial goal/i), {
      target: { value: goal.id },
    });
    fireEvent.change(within(dialog).getByLabelText(/SIP day/i), { target: { value: "10" } });

    fireEvent.click(within(dialog).getByRole("button", { name: /Save investment/i }));

    await waitFor(() =>
      expect(createInvestmentMock).toHaveBeenCalledWith({
        data: {
          fundName: "Personal Flexi Growth",
          goalId: goal.id,
          amfiCode: null,
          category: null,
          riskLevel: null,
          currentValue: 200_000,
          investedAmount: 160_000,
          monthlySip: 8_000,
          sipDay: 10,
        },
      }),
    );

    expect(await screen.findByRole("heading", { name: "My Investments" })).toBeInTheDocument();
    expect(screen.getByText(/Personal Portfolio · 1 SIP/i)).toBeInTheDocument();
    expect(screen.queryByText(/HDFC Top 100/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for Personal Flexi Growth/i }));
    expect(screen.getByText(/Goal horizon: 5 years \(60 months\)/i)).toBeInTheDocument();
    expect(screen.getByText(/60-month horizon/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Reduce next month/i }));
    expect(
      screen.getByRole("heading", { name: /Reduce SIP for 1 month · Home Corpus/i }),
    ).toBeInTheDocument();

    const explainButton = screen.getByRole("button", { name: /Explain this decision/i });
    const askButton = screen.getByRole("button", { name: /Ask Co-Pilot/i });
    expect(explainButton).toBeEnabled();
    expect(askButton).toBeEnabled();
    expect(screen.queryByText(/personal AI consultation/i)).not.toBeInTheDocument();

    askGroqMock.mockResolvedValueOnce({
      text: "Reducing next month lowers your Home Corpus projection slightly.",
      error: null,
      remainingConsultations: 1,
      retryAfterAt: null,
    });
    fireEvent.click(explainButton);

    await waitFor(() =>
      expect(askGroqMock).toHaveBeenCalledWith({
        data: {
          mode: "personal",
          investmentId: INV_1_UUID,
          decision: "reduce",
          annualReturnRate: 0.1,
        },
      }),
    );
    expect(
      await screen.findByText(/Reducing next month lowers your Home Corpus projection slightly\./i),
    ).toBeInTheDocument();
    expect(screen.getByText("1 AI consultation remaining")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Confirm Decision/i }));
    expect(
      screen.getByText(
        /Your next monthly SIP is reduced to ₹4,000 for 1 month, then returns to ₹8,000 per month/i,
      ),
    ).toBeInTheDocument();
  });

  it("handles zero invested/SIP, null goal_id, >4 investments, and deletion back to onboarding without NaN", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    const investments: InvestmentRecord[] = [
      makeInvestment({
        id: INV_1_UUID,
        goalId: null,
        fundName: "Zero Start Holding",
        currentValue: 0,
        investedAmount: 0,
        monthlySip: 0,
        sipDay: null,
      }),
      makeInvestment({
        id: INV_2_UUID,
        goalId: null,
        fundName: "Fund Two",
        currentValue: 10_000,
        investedAmount: 8_000,
        monthlySip: 1_000,
      }),
      makeInvestment({
        id: "33333333-3333-4333-8333-333333333333",
        goalId: null,
        fundName: "Fund Three",
      }),
      makeInvestment({
        id: "44444444-4444-4444-8444-444444444444",
        goalId: null,
        fundName: "Fund Four",
      }),
      makeInvestment({
        id: "55555555-5555-4555-8555-555555555555",
        goalId: null,
        fundName: "Fund Five",
      }),
    ];

    render(<FinLitApp initialUser={VERIFIED_USER} initialPortfolio={{ goals: [], investments }} />);

    expect(screen.getByText(/Personal Portfolio · 5 active SIPs/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pause SIP for Fund Five/i })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("NaN");
    expect(document.body.textContent).not.toContain("Infinity");

    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for Zero Start Holding/i }));
    expect(screen.getByText(/No financial goal linked/i)).toBeInTheDocument();
    expect(screen.getAllByText(/No target set/i).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole("button", { name: /Back to Dashboard/i }));

    deleteInvestmentMock.mockResolvedValueOnce({ data: { id: INV_1_UUID }, error: null });
    getUserPortfolioMock.mockResolvedValueOnce({ goals: [], investments: [] });
    fireEvent.click(screen.getByRole("button", { name: /Delete investment Zero Start Holding/i }));

    const confirmDialog = screen.getByRole("dialog");
    expect(within(confirmDialog).getByText(/Zero Start Holding/)).toBeInTheDocument();
    expect(deleteInvestmentMock).not.toHaveBeenCalled();

    fireEvent.click(within(confirmDialog).getByRole("button", { name: /^Delete$/i }));

    await waitFor(() =>
      expect(deleteInvestmentMock).toHaveBeenCalledWith({
        data: { investmentId: INV_1_UUID },
      }),
    );
    expect(
      await screen.findByRole("heading", { name: "Start your finance journey." }),
    ).toBeInTheDocument();
  });

  it("resets view, decision, and personal data on sign-out and restores personal portfolio across SSR hydration", async () => {
    const goal = makeGoal();
    const inv = makeInvestment({ goalId: goal.id, fundName: "SSR Personal Fund" });

    supabaseAuthGetUserMock.mockResolvedValue({
      data: {
        user: {
          id: VERIFIED_USER.id,
          email: VERIFIED_USER.email,
          email_confirmed_at: "2026-12-05T06:00:00Z",
          user_metadata: { full_name: VERIFIED_USER.fullName },
        },
      },
      error: null,
    });

    render(
      <FinLitApp
        initialUser={VERIFIED_USER}
        initialPortfolio={{ goals: [goal], investments: [inv] }}
      />,
    );

    expect(
      screen.getByRole("button", { name: /Pause SIP for SSR Personal Fund/i }),
    ).toBeInTheDocument();
    await waitFor(() => expect(supabaseOnAuthStateChangeMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for SSR Personal Fund/i }));
    expect(screen.getByText(/Before you change your SIP/i)).toBeInTheDocument();

    act(() => {
      authListener?.("SIGNED_OUT");
    });

    expect(await screen.findByText(/Guest demo/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "My Investments" })).toBeInTheDocument();
    expect(screen.queryByText("SSR Personal Fund")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pause SIP for HDFC Top 100/i })).toBeInTheDocument();
  });

  it("switches cleanly when user ID changes without leaking previous user's records", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    const userAPortfolio: UserPortfolio = {
      goals: [makeGoal({ userId: VERIFIED_USER.id })],
      investments: [makeInvestment({ userId: VERIFIED_USER.id, fundName: "User A Secret Fund" })],
    };
    const userBPortfolio: UserPortfolio = {
      goals: [],
      investments: [
        makeInvestment({
          id: INV_2_UUID,
          userId: SECOND_USER.id,
          goalId: null,
          fundName: "User B Growth Fund",
        }),
      ],
    };

    getUserPortfolioMock.mockResolvedValueOnce(userBPortfolio);

    const { rerender } = render(
      <FinLitApp initialUser={VERIFIED_USER} initialPortfolio={userAPortfolio} />,
    );
    expect(
      screen.getByRole("button", { name: /Pause SIP for User A Secret Fund/i }),
    ).toBeInTheDocument();

    mockSignedInBrowserUser(SECOND_USER);
    rerender(<FinLitApp initialUser={SECOND_USER} initialPortfolio={null} />);

    expect(
      await screen.findByRole("button", { name: /Pause SIP for User B Growth Fund/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText("User A Secret Fund")).not.toBeInTheDocument();
  });

  it("enforces server-side authentication, Zod validation, and goal ownership checks in portfolio.server", async () => {
    serverCreateClientMock.mockReturnValue({});
    serverGetAuthenticatedUserMock.mockResolvedValue(null);

    expect(await getUserPortfolioForCurrentUser()).toBeNull();

    const unauthGoal = await createFinancialGoalForUser({
      name: "Holiday",
      targetCorpus: 200_000,
      durationMonths: 24,
    });
    expect(unauthGoal).toEqual({
      data: null,
      error: "Please sign in to create a financial goal.",
    });

    const maybeSingleMock = vi.fn().mockResolvedValue({ data: null, error: null });
    const eqUserMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const eqIdMock = vi.fn(() => ({ eq: eqUserMock }));
    const selectMock = vi.fn(() => ({ eq: eqIdMock }));
    const fromMock = vi.fn(() => ({ select: selectMock }));
    serverCreateClientMock.mockReturnValue({ from: fromMock });
    serverGetAuthenticatedUserMock.mockResolvedValue(VERIFIED_USER);

    const foreignGoalResult = await createInvestmentForUser({
      fundName: "Owned Investment",
      goalId: GOAL_RETIRE_UUID,
      amfiCode: null,
      category: null,
      riskLevel: null,
      currentValue: 10_000,
      investedAmount: 9_000,
      monthlySip: 1_000,
      sipDay: 5,
    });
    expect(foreignGoalResult).toEqual({
      data: null,
      error: "The selected financial goal was not found for your account.",
    });
    expect(eqUserMock).toHaveBeenCalledWith("user_id", VERIFIED_USER.id);
  });

  it("rejects blank, null, boolean, negative, and non-finite required numeric fields while accepting numeric zero and optional sipDay", async () => {
    const validZero = createInvestmentSchema.safeParse({
      fundName: "Zero Start SIP",
      goalId: "",
      amfiCode: "",
      category: "",
      riskLevel: "",
      currentValue: 0,
      investedAmount: "0",
      monthlySip: 0,
      sipDay: "   ",
    });
    expect(validZero.success).toBe(true);
    if (validZero.success) {
      expect(validZero.data.currentValue).toBe(0);
      expect(validZero.data.investedAmount).toBe(0);
      expect(validZero.data.monthlySip).toBe(0);
      expect(validZero.data.sipDay).toBeNull();
    }

    const validOptionalSipDay = createInvestmentSchema.safeParse({
      fundName: "Day Five Fund",
      goalId: null,
      amfiCode: null,
      category: null,
      riskLevel: null,
      currentValue: 1000,
      investedAmount: 500,
      monthlySip: 200,
      sipDay: "5",
    });
    expect(validOptionalSipDay.success).toBe(true);
    if (validOptionalSipDay.success) {
      expect(validOptionalSipDay.data.sipDay).toBe(5);
    }

    const invalidNumericValues: unknown[] = [
      "",
      "   ",
      null,
      true,
      false,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -1,
      "-0.01",
      "not-a-number",
    ];

    for (const invalidVal of invalidNumericValues) {
      for (const field of ["currentValue", "investedAmount", "monthlySip"] as const) {
        const result = createInvestmentSchema.safeParse({
          fundName: "Valid Name",
          goalId: null,
          amfiCode: null,
          category: null,
          riskLevel: null,
          currentValue: 100,
          investedAmount: 100,
          monthlySip: 100,
          sipDay: null,
          [field]: invalidVal,
        });
        expect(result.success, `Expected ${field}=${String(invalidVal)} to fail`).toBe(false);
      }

      const goalTargetResult = createFinancialGoalSchema.safeParse({
        name: "Goal",
        targetCorpus: invalidVal,
        durationMonths: 24,
      });
      expect(goalTargetResult.success).toBe(false);
    }

    expect(
      createInvestmentSchema.safeParse({
        fundName: "Bool SIP Day",
        goalId: null,
        amfiCode: null,
        category: null,
        riskLevel: null,
        currentValue: 0,
        investedAmount: 0,
        monthlySip: 0,
        sipDay: true,
      }).success,
    ).toBe(false);

    const { runWithStartContext } = await import("@tanstack/start-storage-context");
    const actualPortfolioFunctions = await vi.importActual<
      typeof import("@/lib/portfolio.functions")
    >("@/lib/portfolio.functions");

    const invokeRealServerFn = <T,>(fn: () => Promise<T>) =>
      runWithStartContext(
        {
          request: new Request("http://localhost/_serverFn", { method: "POST" }),
          getRouter: (() => ({})) as never,
          startOptions: {},
          contextAfterGlobalMiddlewares: {},
          executedRequestMiddlewares: new Set(),
          handlerType: "serverFn",
        },
        fn,
      );

    await expect(
      invokeRealServerFn(() =>
        actualPortfolioFunctions.createInvestmentFn({
          data: {
            fundName: "Direct Fn Blank Value",
            goalId: null,
            amfiCode: null,
            category: null,
            riskLevel: null,
            currentValue: "" as unknown as number,
            investedAmount: 1000,
            monthlySip: 500,
            sipDay: null,
          },
        }),
      ),
    ).rejects.toThrow(/Current value is required/i);

    await expect(
      invokeRealServerFn(() =>
        actualPortfolioFunctions.createInvestmentFn({
          data: {
            fundName: "Direct Fn Boolean SIP",
            goalId: null,
            amfiCode: null,
            category: null,
            riskLevel: null,
            currentValue: 1000,
            investedAmount: 1000,
            monthlySip: false as unknown as number,
            sipDay: null,
          },
        }),
      ),
    ).rejects.toThrow(/Monthly SIP must be a valid number/i);

    serverCreateClientMock.mockReturnValue({});
    serverGetAuthenticatedUserMock.mockResolvedValue(null);
    const serverBlankResult = await createInvestmentForUser({
      fundName: "Server Blank Value",
      goalId: null,
      amfiCode: null,
      category: null,
      riskLevel: null,
      currentValue: "   " as unknown as number,
      investedAmount: 0,
      monthlySip: 0,
      sipDay: null,
    });
    expect(serverBlankResult).toEqual({
      data: null,
      error: "Current value is required.",
    });

    const serverValidZeroUnauth = await createInvestmentForUser({
      fundName: "Server Valid Zero",
      goalId: null,
      amfiCode: null,
      category: null,
      riskLevel: null,
      currentValue: 0,
      investedAmount: 0,
      monthlySip: 0,
      sipDay: null,
    });
    expect(serverValidZeroUnauth).toEqual({
      data: null,
      error: "Please sign in to add an investment.",
    });

    mockSignedInBrowserUser(VERIFIED_USER);
    render(
      <FinLitApp initialUser={VERIFIED_USER} initialPortfolio={{ goals: [], investments: [] }} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Add your first investment/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/Fund or investment name/i), {
      target: { value: "Blank Numbers Fund" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Save investment/i }));
    expect(within(dialog).getByText(/Current value is required/i)).toBeInTheDocument();
    expect(createInvestmentMock).not.toHaveBeenCalled();
  });

  it("sets Cache-Control: private, no-store and Vary: Cookie on authenticated SSR responses for /", async () => {
    const routeHeadersFn = IndexRoute.options.headers;
    expect(routeHeadersFn).toBeTypeOf("function");

    type HeadersContext = Parameters<NonNullable<typeof routeHeadersFn>>[0];

    const authRouteResult = await routeHeadersFn!({
      loaderData: { initialUser: VERIFIED_USER, initialPortfolio: { goals: [], investments: [] } },
    } as unknown as HeadersContext);
    expect(authRouteResult).toEqual({
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    });

    const userOnlyResult = await routeHeadersFn!({
      loaderData: { initialUser: VERIFIED_USER, initialPortfolio: null },
    } as unknown as HeadersContext);
    expect(userOnlyResult).toEqual({
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    });

    const portfolioOnlyResult = await routeHeadersFn!({
      loaderData: {
        initialUser: null,
        initialPortfolio: { goals: [makeGoal()], investments: [] },
      },
    } as unknown as HeadersContext);
    expect(portfolioOnlyResult).toEqual({
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    });

    const recoveryOnlyResult = await routeHeadersFn!({
      loaderData: {
        initialUser: null,
        initialPortfolio: null,
        initialRecoveryEmail: "rec@finlit.example",
      },
    } as unknown as HeadersContext);
    expect(recoveryOnlyResult).toEqual({
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
    });

    const guestRouteResult = await routeHeadersFn!({
      loaderData: { initialUser: null, initialPortfolio: null, initialRecoveryEmail: null },
    } as unknown as HeadersContext);
    expect(guestRouteResult).toEqual({ Vary: "Cookie" });
  });

  it("keeps personal portfolio intact when sign-out is cancelled and clears on confirmation", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    const goal = makeGoal();
    const inv = makeInvestment({ goalId: goal.id, fundName: "Confirmed Signout Fund" });

    render(
      <FinLitApp
        initialUser={VERIFIED_USER}
        initialPortfolio={{ goals: [goal], investments: [inv] }}
      />,
    );

    await waitFor(() => expect(supabaseAuthGetUserMock).toHaveBeenCalledTimes(1));
    expect(
      screen.getByRole("button", { name: /Pause SIP for Confirmed Signout Fund/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const confirmDialog = screen.getByRole("dialog");
    expect(
      within(confirmDialog).getByRole("heading", { name: "Are you sure you want to sign out?" }),
    ).toBeInTheDocument();
    expect(within(confirmDialog).getByText(/returns you to guest mode/i)).toBeInTheDocument();

    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Cancel" }));
    expect(supabaseSignOutMock).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /Pause SIP for Confirmed Signout Fund/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(supabaseSignOutMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Guest demo/i)).toBeInTheDocument();
    expect(screen.queryByText("Confirmed Signout Fund")).not.toBeInTheDocument();
  });

  it("opens, cancels via Cancel/Escape/backdrop, deduplicates, handles failures, and confirms investment deletion", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    const goal = makeGoal({ id: GOAL_HOUSE_UUID, name: "Home Corpus" });
    const inv = makeInvestment({
      id: INV_1_UUID,
      goalId: goal.id,
      fundName: "Nifty Index Direct",
    });

    render(
      <FinLitApp
        initialUser={VERIFIED_USER}
        initialPortfolio={{ goals: [goal], investments: [inv] }}
      />,
    );

    // 1. Clicking investment trash icon opens confirmation naming the fund without calling delete
    fireEvent.click(screen.getByRole("button", { name: /Delete investment Nifty Index Direct/i }));
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: /Delete investment "Nifty Index Direct"\?/i }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "This investment will be permanently deleted. This action cannot be undone.",
      ),
    ).toBeInTheDocument();
    expect(deleteInvestmentMock).not.toHaveBeenCalled();

    // 2. Cancel button closes dialog without deleting
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleteInvestmentMock).not.toHaveBeenCalled();

    // 3. Escape cancels without deleting
    fireEvent.click(screen.getByRole("button", { name: /Delete investment Nifty Index Direct/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleteInvestmentMock).not.toHaveBeenCalled();

    // 4. Backdrop click cancels without deleting
    fireEvent.click(screen.getByRole("button", { name: /Delete investment Nifty Index Direct/i }));
    const backdrop = screen.getByRole("dialog").parentElement!;
    fireEvent.click(backdrop);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleteInvestmentMock).not.toHaveBeenCalled();

    // 5. Failure keeps dialog open with alert error and does not falsely report success
    deleteInvestmentMock.mockResolvedValueOnce({
      data: null,
      error: "Could not remove this investment. Please try again.",
    });
    fireEvent.click(screen.getByRole("button", { name: /Delete investment Nifty Index Direct/i }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Delete$/i }));

    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent(
      "Could not remove this investment. Please try again.",
    );
    expect(screen.queryByText(/Removed investment\./i)).not.toBeInTheDocument();

    // 6. Duplicate clicks while pending cannot send multiple requests; confirm refreshes and closes
    let resolveDelete!: (value: { data: { id: string } | null; error: string | null }) => void;
    deleteInvestmentMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelete = resolve;
        }),
    );
    getUserPortfolioMock.mockResolvedValueOnce({ goals: [goal], investments: [] });

    const deleteBtn = within(screen.getByRole("dialog")).getByRole("button", { name: /^Delete$/i });
    fireEvent.click(deleteBtn);
    fireEvent.click(deleteBtn);
    expect(deleteInvestmentMock).toHaveBeenCalledTimes(2); // 1 earlier failure + 1 pending attempt
    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: /Deleting/i }),
    ).toBeDisabled();

    resolveDelete({ data: { id: INV_1_UUID }, error: null });

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/Removed investment\./i)).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Start your finance journey." }),
    ).toBeInTheDocument();
  });

  it("confirms financial goal deletion from Dashboard and PortfolioOnboarding with unlinking explanation", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    const goal = makeGoal({ id: GOAL_HOUSE_UUID, name: "Home Down Payment" });
    const linkedInv = makeInvestment({
      id: INV_1_UUID,
      goalId: goal.id,
      fundName: "Core Flexi Fund",
    });

    // Dashboard path (goal has linked investment)
    const { rerender } = render(
      <FinLitApp
        initialUser={VERIFIED_USER}
        initialPortfolio={{ goals: [goal], investments: [linkedInv] }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Delete goal Home Down Payment/i }));
    const dashDialog = screen.getByRole("dialog");
    expect(
      within(dashDialog).getByRole("heading", {
        name: /Delete financial goal "Home Down Payment"\?/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(dashDialog).getByText(
        "This financial goal will be permanently deleted. This action cannot be undone.",
      ),
    ).toBeInTheDocument();
    expect(
      within(dashDialog).getByText(/Investments linked to this goal will NOT be deleted/i),
    ).toBeInTheDocument();
    expect(
      within(dashDialog).getByText(/become unlinked from the deleted goal/i),
    ).toBeInTheDocument();
    expect(deleteFinancialGoalMock).not.toHaveBeenCalled();

    // Cancel from Dashboard
    fireEvent.click(within(dashDialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(deleteFinancialGoalMock).not.toHaveBeenCalled();

    // Escape and backdrop cancel on goal dialog
    fireEvent.click(screen.getByRole("button", { name: /Delete goal Home Down Payment/i }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Delete goal Home Down Payment/i }));
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // Confirm deletion from Dashboard: linked investment stays in portfolio unlinked
    deleteFinancialGoalMock.mockResolvedValueOnce({ data: { id: GOAL_HOUSE_UUID }, error: null });
    getUserPortfolioMock.mockResolvedValueOnce({
      goals: [],
      investments: [{ ...linkedInv, goalId: null }],
    });
    fireEvent.click(screen.getByRole("button", { name: /Delete goal Home Down Payment/i }));
    const dashDeleteBtn = within(screen.getByRole("dialog")).getByRole("button", {
      name: /^Delete$/i,
    });
    fireEvent.click(dashDeleteBtn);
    fireEvent.click(dashDeleteBtn);

    await waitFor(() => expect(deleteFinancialGoalMock).toHaveBeenCalledTimes(1));
    expect(deleteFinancialGoalMock).toHaveBeenCalledWith({
      data: { goalId: GOAL_HOUSE_UUID },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/Removed financial goal\./i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Pause SIP for Core Flexi Fund/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/No linked goal/i)).toBeInTheDocument();

    // PortfolioOnboarding path (investments empty, saved goals listed)
    const onboardingGoal = makeGoal({ id: GOAL_RETIRE_UUID, name: "Retirement Fund" });
    rerender(
      <FinLitApp
        initialUser={VERIFIED_USER}
        initialPortfolio={{ goals: [onboardingGoal], investments: [] }}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Start your finance journey." }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Delete goal Retirement Fund/i }));

    const onboardingDialog = screen.getByRole("dialog");
    expect(
      within(onboardingDialog).getByRole("heading", {
        name: /Delete financial goal "Retirement Fund"\?/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(onboardingDialog).getByText(
        "This financial goal will be permanently deleted. This action cannot be undone.",
      ),
    ).toBeInTheDocument();
    expect(deleteFinancialGoalMock).toHaveBeenCalledTimes(1);

    deleteFinancialGoalMock.mockResolvedValueOnce({ data: { id: GOAL_RETIRE_UUID }, error: null });
    getUserPortfolioMock.mockResolvedValueOnce({ goals: [], investments: [] });
    fireEvent.click(within(onboardingDialog).getByRole("button", { name: /^Delete$/i }));

    await waitFor(() => expect(deleteFinancialGoalMock).toHaveBeenCalledTimes(2));
    expect(deleteFinancialGoalMock).toHaveBeenLastCalledWith({
      data: { goalId: GOAL_RETIRE_UUID },
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/Removed financial goal\./i)).toBeInTheDocument();
  });

  it("summarizes multi-investment goals, isolates unlinked funds, and simulates combined goal impact without double-counting", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    const goalHome = makeGoal({
      id: GOAL_HOUSE_UUID,
      name: "Home Down Payment",
      targetCorpus: 2_000_000,
      durationMonths: 60,
    });
    const goalEmpty = makeGoal({
      id: GOAL_RETIRE_UUID,
      name: "World Tour",
      targetCorpus: 500_000,
      durationMonths: 36,
    });

    const invA = makeInvestment({
      id: INV_1_UUID,
      goalId: goalHome.id,
      fundName: "Home Core Flexi",
      currentValue: 300_000,
      investedAmount: 240_000,
      monthlySip: 8_000,
    });
    const invB = makeInvestment({
      id: INV_2_UUID,
      goalId: goalHome.id,
      fundName: "Home Debt Cushion",
      currentValue: 200_000,
      investedAmount: 180_000,
      monthlySip: 4_000,
    });
    const invZero = makeInvestment({
      id: "33333333-3333-4333-8333-333333333333",
      goalId: goalHome.id,
      fundName: "Home Zero SIP",
      currentValue: 100_000,
      investedAmount: 100_000,
      monthlySip: 0,
    });
    const invUnlinked = makeInvestment({
      id: "44444444-4444-4444-8444-444444444444",
      goalId: null,
      fundName: "Unlinked Satellite Fund",
      currentValue: 50_000,
      investedAmount: 40_000,
      monthlySip: 2_000,
    });

    const portfolio: UserPortfolio = {
      goals: [goalHome, goalEmpty],
      investments: [invA, invB, invZero, invUnlinked],
    };

    const summaries = summarizePortfolioGoals(portfolio);
    const homeSummary = summaries.find((s) => s.goal.id === goalHome.id)!;
    const emptySummary = summaries.find((s) => s.goal.id === goalEmpty.id)!;
    expect(homeSummary.linkedInvestmentCount).toBe(3);
    expect(homeSummary.combinedCurrentValue).toBe(600_000);
    expect(homeSummary.combinedMonthlySip).toBe(12_000);
    expect(homeSummary.progressPercentage).toBe(30);
    expect(emptySummary.linkedInvestmentCount).toBe(0);
    expect(emptySummary.combinedCurrentValue).toBe(0);
    expect(emptySummary.progressPercentage).toBe(0);
    expect(buildCombinedGoalContext(portfolio, null)).toBeNull();

    render(<FinLitApp initialUser={VERIFIED_USER} initialPortfolio={portfolio} />);

    // Portfolio-wide KPIs must sum individual investments once (650k value, 14k SIP), never double-counting goals
    expect(screen.getByText(inr(650_000))).toBeInTheDocument();
    expect(screen.getByText(inr(14_000))).toBeInTheDocument();

    // Dashboard goal cards display combined goal values and empty state for unlinked goals
    expect(screen.getByText("3 linked SIPs")).toBeInTheDocument();
    expect(screen.getByText(inr(600_000))).toBeInTheDocument();
    expect(screen.getByText("₹12,000/mo")).toBeInTheDocument();
    expect(screen.getByText("30%")).toBeInTheDocument();
    expect(screen.getByText("0 linked SIPs")).toBeInTheDocument();
    expect(screen.getByText("No investments linked yet")).toBeInTheDocument();

    // Selecting Home Core Flexi (₹8,000/mo) keeps sibling SIPs (₹4,000/mo) continuing
    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for Home Core Flexi/i }));

    const expectedPauseA = simulateSipScenario(
      {
        currentValue: 600_000,
        monthlySip: 8_000,
        siblingMonthlySip: 4_000,
        durationMonths: 60,
        targetCorpus: 2_000_000,
      },
      "pause",
      0.1,
    );
    fireEvent.click(screen.getByRole("button", { name: /Pause my SIP anyway/i }));
    expect(screen.getByText(/Combined goal portfolio \(3 investments\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Siblings/i)).toBeInTheDocument();
    expect(screen.getAllByText(inr(expectedPauseA.projectedCorpus)).length).toBeGreaterThanOrEqual(
      1,
    );

    // Switching to Home Debt Cushion (₹4,000/mo) adjusts Fund B while Fund A (₹8,000/mo) continues
    fireEvent.click(screen.getAllByRole("button", { name: /Back to Decision Centre/i })[0]!);
    fireEvent.click(screen.getByRole("button", { name: /Back to Dashboard/i }));
    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for Home Debt Cushion/i }));
    const expectedPauseB = simulateSipScenario(
      {
        currentValue: 600_000,
        monthlySip: 4_000,
        siblingMonthlySip: 8_000,
        durationMonths: 60,
        targetCorpus: 2_000_000,
      },
      "pause",
      0.1,
    );
    fireEvent.click(screen.getByRole("button", { name: /Pause my SIP anyway/i }));
    expect(screen.getAllByText(inr(expectedPauseB.projectedCorpus)).length).toBeGreaterThanOrEqual(
      1,
    );

    // Selecting unlinked investment restores independent 96-month, 0-target simulation
    fireEvent.click(screen.getAllByRole("button", { name: /Back to Decision Centre/i })[0]!);
    fireEvent.click(screen.getByRole("button", { name: /Back to Dashboard/i }));
    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for Unlinked Satellite Fund/i }));
    expect(screen.queryByText(/Combined goal value/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Default 8-year horizon/i)).toBeInTheDocument();
    expect(screen.getAllByText(/No target set/i).length).toBeGreaterThanOrEqual(1);
  });

  it("handles 2nd-success remaining=0 with null retryAfterAt, quota block/unblock timer, unrelated error preservation, and duplicate/stale protection", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    const goal = makeGoal({
      id: GOAL_HOUSE_UUID,
      name: "Home Corpus",
      targetCorpus: 900_000,
      durationMonths: 60,
    });
    const inv = makeInvestment({
      id: INV_1_UUID,
      goalId: goal.id,
      fundName: "Personal Flexi Growth",
      currentValue: 200_000,
      investedAmount: 160_000,
      monthlySip: 8_000,
    });

    render(
      <FinLitApp
        initialUser={VERIFIED_USER}
        initialPortfolio={{ goals: [goal], investments: [inv] }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for Personal Flexi Growth/i }));
    fireEvent.click(screen.getByRole("button", { name: /Pause my SIP anyway/i }));

    // 1st consultation succeeds -> 1 remaining
    askGroqMock.mockResolvedValueOnce({
      text: "First personal explanation.",
      error: null,
      remainingConsultations: 1,
      retryAfterAt: null,
    });
    fireEvent.click(screen.getByRole("button", { name: /Explain this decision/i }));
    expect(await screen.findByText("First personal explanation.")).toBeInTheDocument();
    expect(screen.getByText("1 AI consultation remaining")).toBeInTheDocument();

    // Unrelated error preserves remaining=1 and keeps Retry visible
    fireEvent.change(screen.getByLabelText(/Ask AI Co-Pilot a question/i), {
      target: { value: "Why?" },
    });
    askGroqMock.mockResolvedValueOnce({
      text: null,
      error: "AI assistant is temporarily unavailable.",
    });
    fireEvent.click(screen.getByRole("button", { name: /Ask Co-Pilot/i }));
    expect(
      await screen.findByText(/AI assistant is temporarily unavailable\./i),
    ).toBeInTheDocument();
    expect(screen.getByText("1 AI consultation remaining")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();

    // 2nd consultation succeeds -> remaining=0 with retryAfterAt=null, controls stay enabled
    askGroqMock.mockResolvedValueOnce({
      text: "Second personal explanation.",
      error: null,
      remainingConsultations: 0,
      retryAfterAt: null,
    });
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(await screen.findByText("Second personal explanation.")).toBeInTheDocument();
    expect(screen.queryByText(/AI consultation/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Explain this decision/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Ask Co-Pilot/i })).toBeEnabled();

    // Switch rate so lastSuccessKeyRef differs; 3rd request blocked with missing retryAfterAt does NOT lock controls
    fireEvent.click(screen.getByRole("button", { name: /12% return/i }));
    askGroqMock.mockResolvedValueOnce({
      text: null,
      error: "You have used all 2 personal AI consultations for the rolling 24-hour window.",
      remainingConsultations: 0,
      retryAfterAt: null,
    });
    fireEvent.click(screen.getByRole("button", { name: /Explain this decision/i }));
    expect(
      await screen.findByText(/You have used all 2 personal AI consultations/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Explain this decision/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();

    // Blocked with valid future retryAfterAt -> disables controls, hides Retry, then auto-unblocks after deadline
    const futureRetryIso = new Date(Date.now() + 1_200).toISOString();
    askGroqMock.mockResolvedValueOnce({
      text: null,
      error: "You have used all 2 personal AI consultations for the rolling 24-hour window.",
      remainingConsultations: 0,
      retryAfterAt: futureRetryIso,
    });
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Explain this decision/i })).toBeDisabled(),
    );
    expect(screen.getByRole("button", { name: /Ask Co-Pilot/i })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Retry/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Try again after/i)).toBeInTheDocument();

    await waitFor(
      () => expect(screen.getByRole("button", { name: /Explain this decision/i })).toBeEnabled(),
      { timeout: 3_500 },
    );
    expect(screen.queryByText(/Try again after/i)).not.toBeInTheDocument();
  }, 15_000);

  it("prevents duplicate in-flight personal AI calls and resets quota + ignores stale responses on sign-out", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    let authListener: ((event: string) => void) | null = null;
    supabaseOnAuthStateChangeMock.mockImplementation((cb) => {
      authListener = (event: string) => cb(event, null);
      return {
        data: { subscription: { unsubscribe: vi.fn() } },
      };
    });
    const goal = makeGoal({
      id: GOAL_HOUSE_UUID,
      name: "Home Corpus",
      targetCorpus: 900_000,
      durationMonths: 60,
    });
    const inv = makeInvestment({
      id: INV_1_UUID,
      goalId: goal.id,
      fundName: "Personal Flexi Growth",
      currentValue: 200_000,
      investedAmount: 160_000,
      monthlySip: 8_000,
    });

    let resolvePending!: (value: {
      text: string | null;
      error: string | null;
      remainingConsultations?: number | null;
      retryAfterAt?: string | null;
    }) => void;
    askGroqMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        }),
    );

    render(
      <FinLitApp
        initialUser={VERIFIED_USER}
        initialPortfolio={{ goals: [goal], investments: [inv] }}
      />,
    );
    await waitFor(() => expect(supabaseOnAuthStateChangeMock).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for Personal Flexi Growth/i }));
    fireEvent.click(screen.getByRole("button", { name: /Pause my SIP anyway/i }));

    const explainButton = screen.getByRole("button", { name: /Explain this decision/i });
    fireEvent.click(explainButton);
    fireEvent.click(explainButton);
    expect(askGroqMock).toHaveBeenCalledTimes(1);

    // Sign out while request is in flight -> resets to guest dashboard & ignores stale resolution
    act(() => {
      authListener?.("SIGNED_OUT");
    });

    expect(await screen.findByText(/Guest demo/i)).toBeInTheDocument();

    resolvePending({
      text: "Stale personal response",
      error: null,
      remainingConsultations: 0,
      retryAfterAt: null,
    });

    expect(screen.getByRole("heading", { name: "My Investments" })).toBeInTheDocument();
    expect(screen.queryByText("Stale personal response")).not.toBeInTheDocument();
    expect(screen.queryByText(/AI consultation/i)).not.toBeInTheDocument();
  });

  it("displays '2 AI consultations available' when personalQuota.remaining === 2", async () => {
    mockSignedInBrowserUser(VERIFIED_USER);
    const goal = makeGoal({
      id: GOAL_HOUSE_UUID,
      name: "Home Corpus",
      targetCorpus: 900_000,
      durationMonths: 60,
    });
    const inv = makeInvestment({
      id: INV_1_UUID,
      goalId: goal.id,
      fundName: "Personal Flexi Growth",
      currentValue: 200_000,
      investedAmount: 160_000,
      monthlySip: 8_000,
    });

    render(
      <FinLitApp
        initialUser={VERIFIED_USER}
        initialPortfolio={{ goals: [goal], investments: [inv] }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Pause SIP for Personal Flexi Growth/i }));
    fireEvent.click(screen.getByRole("button", { name: /Pause my SIP anyway/i }));

    askGroqMock.mockResolvedValueOnce({
      text: "Quota still at 2.",
      error: null,
      remainingConsultations: 2,
      retryAfterAt: null,
    });
    fireEvent.click(screen.getByRole("button", { name: /Explain this decision/i }));

    expect(await screen.findByText("Quota still at 2.")).toBeInTheDocument();
    expect(screen.getByText("2 AI consultations available")).toBeInTheDocument();
  });
});
