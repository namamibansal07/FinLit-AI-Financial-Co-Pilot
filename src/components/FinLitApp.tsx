import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Loader2,
  LogIn,
  LogOut,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { AuthModal, type AuthModalMode, type AuthModalStep } from "@/components/AuthModal";
import { CoPilot } from "@/components/CoPilot";
import { Dashboard } from "@/components/Dashboard";
import { FeedbackSection } from "@/components/FeedbackSection";
import { GlobeBackdrop } from "@/components/GlobeBackdrop";
import { type AiExplanationState, GoalImpact } from "@/components/GoalImpact";
import {
  GoalFormModal,
  InvestmentFormModal,
  PortfolioEmptyState,
} from "@/components/PortfolioOnboarding";
import { askGroq } from "@/lib/ai.functions";
import { formatAuthErrorMessage } from "@/lib/auth.errors";
import { clearRecoverySessionFn } from "@/lib/auth.functions";
import type { AuthenticatedUser } from "@/lib/auth.types";
import { inr } from "@/lib/funds";
import {
  createFinancialGoalFn,
  createInvestmentFn,
  deleteFinancialGoalFn,
  deleteInvestmentFn,
  getUserPortfolioFn,
} from "@/lib/portfolio.functions";
import {
  type CombinedGoalContext,
  type CreateFinancialGoalInput,
  type CreateInvestmentInput,
  type PortfolioItem,
  type UserPortfolio,
  buildCombinedGoalContext,
  sampleFundsToPortfolioItems,
  userPortfolioToItems,
} from "@/lib/portfolio.types";
import { ILLUSTRATIVE_DURATION_MONTHS, buildWealthTrajectory } from "@/lib/sip-charts";
import {
  DEFAULT_RETURN_RATES,
  compareAllScenarios,
  compareScenariosForRate,
  type SipScenarioId,
  type SipScenarioResult,
  type SipSimulationInput,
} from "@/lib/sip-engine";
import { checkSupabaseBrowserConfigured, getBrowserSupabaseClient } from "@/lib/supabase.browser";

type View = "dashboard" | "decision" | "impact" | "confirmation";

type DeleteConfirmTarget = {
  kind: "goal" | "investment";
  id: string;
  name: string;
  linkedInvestmentCount?: number;
};

const STEPS: readonly { id: View; num: number; label: string }[] = [
  { id: "dashboard", num: 1, label: "Dashboard" },
  { id: "decision", num: 2, label: "Decision" },
  { id: "impact", num: 3, label: "Impact" },
  { id: "confirmation", num: 4, label: "Confirm" },
];

type SupportedReturnRate = (typeof DEFAULT_RETURN_RATES)[number];

function isSupportedReturnRate(rate: number): rate is SupportedReturnRate {
  return (DEFAULT_RETURN_RATES as readonly number[]).includes(rate);
}

const INITIAL_AI_STATE: AiExplanationState = {
  status: "idle",
  text: null,
  error: null,
  customQuestion: "",
};

function mapSupabaseSessionUser(rawUser: {
  id: string;
  email?: string | null | undefined;
  email_confirmed_at?: string | null | undefined;
  user_metadata?: Record<string, unknown> | null | undefined;
}): AuthenticatedUser {
  const rawName = rawUser.user_metadata?.["full_name"];
  const fullName = typeof rawName === "string" && rawName.trim().length > 0 ? rawName.trim() : null;
  return {
    id: rawUser.id,
    email: rawUser.email ?? null,
    emailConfirmed: Boolean(rawUser.email_confirmed_at),
    fullName,
  };
}

const SAMPLE_PORTFOLIO_ITEMS = sampleFundsToPortfolioItems();

type PersonalAiQuotaState = {
  remaining: number | null;
  retryAfterAt: string | null;
  blockedUntilMs: number | null;
};

const INITIAL_PERSONAL_QUOTA: PersonalAiQuotaState = {
  remaining: null,
  retryAfterAt: null,
  blockedUntilMs: null,
};

function formatRetryAfterTime(retryAfterAt: string | null): string | null {
  if (!retryAfterAt) return null;
  const parsedMs = Date.parse(retryAfterAt);
  if (!Number.isFinite(parsedMs)) return null;
  try {
    return new Date(parsedMs).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return null;
  }
}

export function FinLitApp({
  initialUser = null,
  initialPortfolio = null,
  initialRecoveryEmail = null,
}: {
  initialUser?: AuthenticatedUser | null | undefined;
  initialPortfolio?: UserPortfolio | null | undefined;
  initialRecoveryEmail?: string | null | undefined;
} = {}) {
  const [view, setView] = useState<View>("dashboard");
  const [selectedSampleItem, setSelectedSampleItem] = useState<PortfolioItem>(
    SAMPLE_PORTFOLIO_ITEMS[0]!,
  );
  const [selectedPersonalId, setSelectedPersonalId] = useState<string | null>(null);
  const [selectedDecision, setSelectedDecision] = useState<SipScenarioId | null>(null);
  const [selectedRate, setSelectedRate] = useState<SupportedReturnRate>(DEFAULT_RETURN_RATES[1]);
  const [stepAmt, setStepAmt] = useState(SAMPLE_PORTFOLIO_ITEMS[0]!.monthlySip);
  const [aiState, setAiState] = useState<AiExplanationState>(INITIAL_AI_STATE);
  const [personalAiQuota, setPersonalAiQuota] =
    useState<PersonalAiQuotaState>(INITIAL_PERSONAL_QUOTA);
  const [user, setUser] = useState<AuthenticatedUser | null>(initialUser);
  const [portfolio, setPortfolio] = useState<UserPortfolio | null>(initialPortfolio);
  const [portfolioLoading, setPortfolioLoading] = useState<boolean>(
    Boolean(initialUser && !initialPortfolio),
  );
  const [portfolioError, setPortfolioError] = useState<string | null>(null);
  const [portfolioStatus, setPortfolioStatus] = useState<string | null>(null);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [investmentModalOpen, setInvestmentModalOpen] = useState(false);
  const [deletingGoalId, setDeletingGoalId] = useState<string | null>(null);
  const [deletingInvestmentId, setDeletingInvestmentId] = useState<string | null>(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<DeleteConfirmTarget | null>(null);
  const [deleteConfirmError, setDeleteConfirmError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(initialRecoveryEmail !== null);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>("signIn");
  const [authModalStep, setAuthModalStep] = useState<AuthModalStep | undefined>(
    initialRecoveryEmail !== null ? "forgotNewPassword" : undefined,
  );
  const [recoveryEmail, setRecoveryEmail] = useState<string | null>(initialRecoveryEmail);
  const [authResetCounter, setAuthResetCounter] = useState(0);
  const [feedbackResetCounter, setFeedbackResetCounter] = useState(0);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [authBannerError, setAuthBannerError] = useState<string | null>(null);

  const latestAiTokenRef = useRef(0);
  const inFlightAiTokenRef = useRef<number | null>(null);
  const lastSuccessKeyRef = useRef<string | null>(null);
  const portfolioFetchTokenRef = useRef(0);
  const prevUserIdRef = useRef<string | null>(initialUser?.id ?? null);
  const currentUserIdRef = useRef<string | null>(initialUser?.id ?? null);
  const fetchedForUserIdRef = useRef<string | null>(
    initialUser && initialPortfolio ? initialUser.id : null,
  );
  const passwordRecoveryActiveRef = useRef(initialRecoveryEmail !== null);
  const mountedRef = useRef(true);
  const deleteInFlightRef = useRef(false);
  const cancelDeleteBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser]);

  useEffect(() => {
    if (initialRecoveryEmail !== null) {
      passwordRecoveryActiveRef.current = true;
      setUser(null);
      setRecoveryEmail(initialRecoveryEmail);
      setAuthModalMode("signIn");
      setAuthModalStep("forgotNewPassword");
      setAuthModalOpen(true);
    }
  }, [initialRecoveryEmail]);

  useEffect(() => {
    if (initialPortfolio !== undefined && initialPortfolio !== null) {
      setPortfolio(initialPortfolio);
      setPortfolioLoading(false);
      setPortfolioError(null);
      if (initialUser) {
        fetchedForUserIdRef.current = initialUser.id;
      }
    }
  }, [initialPortfolio, initialUser]);

  const resetAiResult = useCallback(() => {
    latestAiTokenRef.current += 1;
    inFlightAiTokenRef.current = null;
    lastSuccessKeyRef.current = null;
    setAiState(INITIAL_AI_STATE);
  }, []);

  const loadPortfolioForUser = useCallback(async (targetUserId: string) => {
    const fetchToken = ++portfolioFetchTokenRef.current;
    setPortfolioLoading(true);
    setPortfolioError(null);

    try {
      const nextPortfolio = await getUserPortfolioFn();
      if (
        !mountedRef.current ||
        portfolioFetchTokenRef.current !== fetchToken ||
        currentUserIdRef.current !== targetUserId
      ) {
        return;
      }

      if (nextPortfolio === null) {
        setPortfolio(null);
        setPortfolioError("Could not load your personal portfolio right now. Please try again.");
        return;
      }

      setPortfolio(nextPortfolio);
    } catch {
      if (
        !mountedRef.current ||
        portfolioFetchTokenRef.current !== fetchToken ||
        currentUserIdRef.current !== targetUserId
      ) {
        return;
      }
      setPortfolioError("Unable to load your personal portfolio right now. Please try again.");
    } finally {
      if (mountedRef.current && portfolioFetchTokenRef.current === fetchToken) {
        setPortfolioLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const nextUserId = user?.id ?? null;
    const prevUserId = prevUserIdRef.current;
    currentUserIdRef.current = nextUserId;

    if (nextUserId !== prevUserId) {
      prevUserIdRef.current = nextUserId;
      fetchedForUserIdRef.current = null;
      portfolioFetchTokenRef.current += 1;
      setView("dashboard");
      setSelectedPersonalId(null);
      setSelectedDecision(null);
      setSelectedRate(DEFAULT_RETURN_RATES[1]);
      setStepAmt(SAMPLE_PORTFOLIO_ITEMS[0]!.monthlySip);
      resetAiResult();
      setPersonalAiQuota(INITIAL_PERSONAL_QUOTA);
      setGoalModalOpen(false);
      setInvestmentModalOpen(false);
      setSignOutConfirmOpen(false);
      setPortfolioStatus(null);
      setPortfolioError(null);
      setDeletingGoalId(null);
      setDeletingInvestmentId(null);
      setDeleteConfirmTarget(null);
      setDeleteConfirmError(null);
      deleteInFlightRef.current = false;

      if (!nextUserId) {
        setAuthResetCounter((count) => count + 1);
        setPortfolio(null);
        setPortfolioLoading(false);
        return;
      }

      setPortfolio(null);
      fetchedForUserIdRef.current = nextUserId;
      void loadPortfolioForUser(nextUserId);
      return;
    }

    if (nextUserId && fetchedForUserIdRef.current !== nextUserId) {
      fetchedForUserIdRef.current = nextUserId;
      void loadPortfolioForUser(nextUserId);
    }
  }, [user?.id, loadPortfolioForUser, resetAiResult]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const authStatus = url.searchParams.get("auth");
    if (authStatus === "verification_failed" || authStatus === "invalid_callback") {
      setAuthBannerError(
        "Email verification link expired or invalid. Please sign in or request a new confirmation email.",
      );
      url.searchParams.delete("auth");
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let authVersion = 0;
    let unsubscribe: (() => void) | undefined;

    void (async () => {
      try {
        if (!(await checkSupabaseBrowserConfigured()) || !active) return;

        const supabase = await getBrowserSupabaseClient();
        if (!active) return;

        const syncVerifiedUser = async () => {
          const callVersion = authVersion;
          if (passwordRecoveryActiveRef.current) return;
          try {
            const { data, error } = await supabase.auth.getUser();
            if (!active || callVersion !== authVersion || passwordRecoveryActiveRef.current) return;
            if (error || !data.user) {
              setUser(null);
              return;
            }
            setUser(mapSupabaseSessionUser(data.user));
          } catch {
            // Keep existing UI state if verification check fails transiently offline.
          }
        };

        void syncVerifiedUser();

        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((event, session) => {
          if (!active) return;
          if (event === "PASSWORD_RECOVERY") {
            authVersion += 1;
            passwordRecoveryActiveRef.current = true;
            setUser(null);
            setRecoveryEmail(session?.user?.email ?? "");
            setAuthModalMode("signIn");
            setAuthModalStep("forgotNewPassword");
            setAuthModalOpen(true);
            return;
          }
          if (passwordRecoveryActiveRef.current) {
            return;
          }
          if (event === "SIGNED_OUT") {
            authVersion += 1;
            setUser(null);
            return;
          }
          if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
            authVersion += 1;
            void syncVerifiedUser();
          }
        });

        if (!active) {
          subscription.unsubscribe();
          return;
        }
        unsubscribe = () => subscription.unsubscribe();
      } catch {
        // Ignore browser client bootstrap errors during unconfigured guest exploration.
      }
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  const openAuthModal = (mode: AuthModalMode) => {
    setAuthBannerError(null);
    setAuthModalMode(mode);
    setAuthModalStep(undefined);
    setAuthModalOpen(true);
  };

  const cleanupRecoverySession = useCallback(async () => {
    const wasRecoveryActive = passwordRecoveryActiveRef.current;
    passwordRecoveryActiveRef.current = false;

    try {
      await clearRecoverySessionFn();
    } catch {
      // Ignore RPC failures when rendered in isolated component tests without server runtime.
    }

    if (wasRecoveryActive) {
      try {
        if (await checkSupabaseBrowserConfigured()) {
          const supabase = await getBrowserSupabaseClient();
          await supabase.auth.signOut({ scope: "local" });
        }
      } catch {
        // Ignore client sign-out errors during recovery cleanup.
      }
    }
  }, []);

  useEffect(() => {
    if (!signOutConfirmOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSigningOut) {
        setSignOutConfirmOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [signOutConfirmOpen, isSigningOut]);

  const isDeletingPortfolioItem = Boolean(deletingGoalId || deletingInvestmentId);

  useEffect(() => {
    if (!deleteConfirmTarget) return;
    cancelDeleteBtnRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleteInFlightRef.current) {
        setDeleteConfirmTarget(null);
        setDeleteConfirmError(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deleteConfirmTarget]);

  const handleSignOut = async () => {
    if (isSigningOut) return;

    setIsSigningOut(true);
    setAuthBannerError(null);
    setFeedbackResetCounter((count) => count + 1);
    try {
      if (!(await checkSupabaseBrowserConfigured())) {
        setSignOutConfirmOpen(false);
        setUser(null);
        return;
      }

      const supabase = await getBrowserSupabaseClient();
      const { error } = await supabase.auth.signOut();
      if (error) {
        setSignOutConfirmOpen(false);
        setAuthBannerError(formatAuthErrorMessage(error, "signOut"));
        return;
      }
      setSignOutConfirmOpen(false);
      setUser(null);
    } catch (caughtError) {
      setSignOutConfirmOpen(false);
      setAuthBannerError(formatAuthErrorMessage(caughtError, "signOut"));
    } finally {
      setIsSigningOut(false);
    }
  };

  const personalItems = useMemo(
    () => (portfolio ? userPortfolioToItems(portfolio) : []),
    [portfolio],
  );

  const activeItem: PortfolioItem | null = useMemo(() => {
    if (!user) {
      return selectedSampleItem;
    }
    if (selectedPersonalId) {
      return personalItems.find((item) => item.id === selectedPersonalId) ?? null;
    }
    return null;
  }, [user, selectedSampleItem, selectedPersonalId, personalItems]);

  useEffect(() => {
    if (
      user &&
      selectedPersonalId &&
      !personalItems.some((item) => item.id === selectedPersonalId)
    ) {
      setSelectedPersonalId(null);
      setSelectedDecision(null);
      resetAiResult();
      setView("dashboard");
    }
  }, [user, selectedPersonalId, personalItems, resetAiResult]);

  const handleCreateGoal = async (input: CreateFinancialGoalInput) => {
    setPortfolioError(null);
    setPortfolioStatus(null);
    const result = await createFinancialGoalFn({ data: input });
    if (result.error || !result.data) {
      return result;
    }

    const createdGoal = result.data;
    const freshPortfolio = await getUserPortfolioFn().catch(() => null);
    if (freshPortfolio) {
      setPortfolio(freshPortfolio);
    } else {
      setPortfolio((prev) => ({
        goals: [...(prev?.goals ?? []), createdGoal],
        investments: prev?.investments ?? [],
      }));
    }
    setPortfolioStatus(`Saved goal "${createdGoal.name}".`);
    return result;
  };

  const handleCreateInvestment = async (input: CreateInvestmentInput) => {
    setPortfolioError(null);
    setPortfolioStatus(null);
    const result = await createInvestmentFn({ data: input });
    if (result.error || !result.data) {
      return result;
    }

    const createdInvestment = result.data;
    const freshPortfolio = await getUserPortfolioFn().catch(() => null);
    if (freshPortfolio) {
      setPortfolio(freshPortfolio);
    } else {
      setPortfolio((prev) => ({
        goals: prev?.goals ?? [],
        investments: [...(prev?.investments ?? []), createdInvestment],
      }));
    }
    setPortfolioStatus(`Added investment "${createdInvestment.fundName}".`);
    return result;
  };

  const requestDeleteGoal = async (goalId: string) => {
    if (deleteInFlightRef.current) return;
    const goal = portfolio?.goals.find((item) => item.id === goalId);
    if (!goal) return;
    const linkedInvestmentCount = (portfolio?.investments ?? []).filter(
      (item) => item.goalId === goal.id,
    ).length;
    setDeleteConfirmError(null);
    setDeleteConfirmTarget({
      kind: "goal",
      id: goal.id,
      name: goal.name,
      linkedInvestmentCount,
    });
  };

  const requestDeleteInvestment = async (investmentId: string) => {
    if (deleteInFlightRef.current) return;
    const investment = portfolio?.investments.find((item) => item.id === investmentId);
    if (!investment) return;
    setDeleteConfirmError(null);
    setDeleteConfirmTarget({
      kind: "investment",
      id: investment.id,
      name: investment.fundName,
    });
  };

  const closeDeleteConfirmDialog = () => {
    if (deleteInFlightRef.current) return;
    setDeleteConfirmTarget(null);
    setDeleteConfirmError(null);
  };

  const handleConfirmDelete = async () => {
    const target = deleteConfirmTarget;
    if (!target || deleteInFlightRef.current) return;

    deleteInFlightRef.current = true;
    setDeleteConfirmError(null);
    setPortfolioError(null);
    setPortfolioStatus(null);

    if (target.kind === "goal") {
      setDeletingGoalId(target.id);
      try {
        const result = await deleteFinancialGoalFn({ data: { goalId: target.id } });
        if (result.error) {
          setDeleteConfirmError(result.error);
          return;
        }
        const freshPortfolio = await getUserPortfolioFn().catch(() => null);
        if (freshPortfolio) {
          setPortfolio(freshPortfolio);
        } else {
          setPortfolio((prev) =>
            prev
              ? {
                  goals: prev.goals.filter((goal) => goal.id !== target.id),
                  investments: prev.investments.map((inv) =>
                    inv.goalId === target.id ? { ...inv, goalId: null } : inv,
                  ),
                }
              : null,
          );
        }
        setDeleteConfirmTarget(null);
        setDeleteConfirmError(null);
        setPortfolioStatus("Removed financial goal.");
      } catch {
        setDeleteConfirmError("Unable to remove financial goal right now. Please try again.");
      } finally {
        deleteInFlightRef.current = false;
        setDeletingGoalId(null);
      }
      return;
    }

    setDeletingInvestmentId(target.id);
    try {
      const result = await deleteInvestmentFn({ data: { investmentId: target.id } });
      if (result.error) {
        setDeleteConfirmError(result.error);
        return;
      }
      if (selectedPersonalId === target.id) {
        setSelectedPersonalId(null);
        setSelectedDecision(null);
        resetAiResult();
        setView("dashboard");
      }
      const freshPortfolio = await getUserPortfolioFn().catch(() => null);
      if (freshPortfolio) {
        setPortfolio(freshPortfolio);
      } else {
        setPortfolio((prev) =>
          prev
            ? {
                goals: prev.goals,
                investments: prev.investments.filter((inv) => inv.id !== target.id),
              }
            : null,
        );
      }
      setDeleteConfirmTarget(null);
      setDeleteConfirmError(null);
      setPortfolioStatus("Removed investment.");
    } catch {
      setDeleteConfirmError("Unable to remove investment right now. Please try again.");
    } finally {
      deleteInFlightRef.current = false;
      setDeletingInvestmentId(null);
    }
  };

  const effectiveItem = activeItem ?? SAMPLE_PORTFOLIO_ITEMS[0]!;
  const combinedGoalContext = useMemo(
    () => buildCombinedGoalContext(portfolio, activeItem),
    [portfolio, activeItem],
  );
  const effectiveDurationMonths =
    combinedGoalContext?.durationMonths ?? effectiveItem.goal.durationMonths;
  const simulationInput: SipSimulationInput = combinedGoalContext
    ? {
        currentValue: combinedGoalContext.combinedCurrentValue,
        monthlySip: combinedGoalContext.selectedMonthlySip,
        siblingMonthlySip: combinedGoalContext.siblingMonthlySip,
        durationMonths: combinedGoalContext.durationMonths,
        targetCorpus: combinedGoalContext.targetCorpus,
      }
    : {
        currentValue: effectiveItem.currentValue,
        monthlySip: effectiveItem.monthlySip,
        durationMonths: effectiveDurationMonths,
        targetCorpus: effectiveItem.goal.isLinked ? effectiveItem.goal.target : 0,
      };
  const scenarioResults = compareScenariosForRate(simulationInput, selectedRate);
  const allRateResults = compareAllScenarios(simulationInput, DEFAULT_RETURN_RATES);
  const activeDecision: SipScenarioId = selectedDecision ?? "continue";
  const trajectory = buildWealthTrajectory(simulationInput, selectedRate, activeDecision);

  const handleSelectRate = (rate: number) => {
    if (rate === selectedRate || !isSupportedReturnRate(rate)) return;
    setSelectedRate(rate);
    resetAiResult();
  };

  useEffect(() => {
    const blockedUntilMs = personalAiQuota.blockedUntilMs;
    if (blockedUntilMs === null) return;

    const remainingMs = blockedUntilMs - Date.now();
    if (remainingMs <= 0) {
      setPersonalAiQuota((prev) =>
        prev.blockedUntilMs !== null && Date.now() >= prev.blockedUntilMs
          ? { ...prev, retryAfterAt: null, blockedUntilMs: null }
          : prev,
      );
      return;
    }

    const delayMs = Math.min(remainingMs, 2_147_483_647);
    const timeoutId = window.setTimeout(() => {
      setPersonalAiQuota((prev) => {
        if (prev.blockedUntilMs === null || Date.now() < prev.blockedUntilMs) {
          return prev;
        }
        return { ...prev, retryAfterAt: null, blockedUntilMs: null };
      });
    }, delayMs);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [personalAiQuota.blockedUntilMs]);

  const handleExplainDecision = async () => {
    if (inFlightAiTokenRef.current !== null) return;
    const isPersonal = effectiveItem.source === "personal";
    if (!isPersonal && effectiveItem.sampleFundCode === null) {
      return;
    }
    if (
      isPersonal &&
      personalAiQuota.blockedUntilMs !== null &&
      Date.now() < personalAiQuota.blockedUntilMs
    ) {
      return;
    }

    const trimmedQuestion = aiState.customQuestion.trim();
    const requestKey = isPersonal
      ? `personal|${effectiveItem.id}|${activeDecision}|${selectedRate}|${trimmedQuestion}`
      : `sample|${effectiveItem.sampleFundCode}|${activeDecision}|${selectedRate}|${trimmedQuestion}`;
    if (aiState.status === "success" && lastSuccessKeyRef.current === requestKey) {
      return;
    }

    const requestToken = ++latestAiTokenRef.current;
    inFlightAiTokenRef.current = requestToken;
    setAiState((prev) => ({ ...prev, status: "loading", text: null, error: null }));

    try {
      const response = await askGroq({
        data: isPersonal
          ? {
              mode: "personal",
              investmentId: effectiveItem.id,
              decision: activeDecision,
              annualReturnRate: selectedRate,
              ...(trimmedQuestion ? { customQuestion: trimmedQuestion } : {}),
            }
          : {
              fundCode: effectiveItem.sampleFundCode!,
              decision: activeDecision,
              annualReturnRate: selectedRate,
              ...(trimmedQuestion ? { customQuestion: trimmedQuestion } : {}),
            },
      });
      if (latestAiTokenRef.current !== requestToken) return;

      if (response.error || !response.text) {
        if (isPersonal && response.remainingConsultations === 0) {
          const retryAfterAt =
            typeof response.retryAfterAt === "string" ? response.retryAfterAt : null;
          const parsedMs = retryAfterAt ? Date.parse(retryAfterAt) : NaN;
          const validFutureBlock = Number.isFinite(parsedMs) && parsedMs > Date.now();
          setPersonalAiQuota({
            remaining: 0,
            retryAfterAt: validFutureBlock ? retryAfterAt : null,
            blockedUntilMs: validFutureBlock ? parsedMs : null,
          });
        }
        setAiState((prev) => ({
          ...prev,
          status: "error",
          text: null,
          error: response.error ?? "AI assistant is temporarily unavailable.",
        }));
        return;
      }

      if (isPersonal && typeof response.remainingConsultations === "number") {
        setPersonalAiQuota({
          remaining: response.remainingConsultations,
          retryAfterAt: null,
          blockedUntilMs: null,
        });
      }

      lastSuccessKeyRef.current = requestKey;
      setAiState((prev) => ({
        ...prev,
        status: "success",
        text: response.text,
        error: null,
      }));
    } catch {
      if (latestAiTokenRef.current !== requestToken) return;

      setAiState((prev) => ({
        ...prev,
        status: "error",
        text: null,
        error: "AI assistant is temporarily unavailable.",
      }));
    } finally {
      if (inFlightAiTokenRef.current === requestToken) {
        inFlightAiTokenRef.current = null;
      }
    }
  };

  const isPersonalQuotaBlocked =
    effectiveItem.source === "personal" &&
    personalAiQuota.blockedUntilMs !== null &&
    Date.now() < personalAiQuota.blockedUntilMs;
  const formattedRetryTime = isPersonalQuotaBlocked
    ? formatRetryAfterTime(personalAiQuota.retryAfterAt)
    : null;
  const personalAiDisabledReason = isPersonalQuotaBlocked
    ? formattedRetryTime
      ? `You have used all 2 personal AI consultations for this 24-hour window. Try again after ${formattedRetryTime}.`
      : "You have used all 2 personal AI consultations for this 24-hour window. Please try again later."
    : null;

  const activeStepIndex = STEPS.findIndex((step) => step.id === view);

  return (
    <div className="relative min-h-screen text-white">
      <GlobeBackdrop />

      <div className="relative z-10 flex min-h-screen flex-col">
        <header className="sticky top-0 z-20 border-b border-white/15 bg-black/75 shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-3.5 py-3.5 sm:gap-4 sm:px-6 sm:py-4">
            <button
              type="button"
              onClick={() => setView("dashboard")}
              className="inline-flex shrink-0 items-center gap-2.5 text-left text-xl font-extrabold tracking-tight text-white transition hover:opacity-90 sm:gap-3 sm:text-[1.65rem]"
            >
              <span
                aria-hidden="true"
                className="grid h-9 w-9 place-items-center rounded-xl border border-white/20 bg-gradient-to-br from-violet-500/35 via-violet-500/15 to-emerald-400/25 shadow-[0_0_24px_rgba(167,139,250,0.28)] sm:h-10 sm:w-10"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
                  <defs>
                    <linearGradient id="finlitLogoGrad" x1="3" y1="19" x2="21" y2="5">
                      <stop offset="0%" stopColor="#a78bfa" />
                      <stop offset="100%" stopColor="#34d399" />
                    </linearGradient>
                  </defs>
                  <rect x="4" y="14" width="3" height="6" rx="1.2" fill="#a78bfa" opacity="0.55" />
                  <rect
                    x="10.5"
                    y="10.5"
                    width="3"
                    height="9.5"
                    rx="1.2"
                    fill="#a78bfa"
                    opacity="0.8"
                  />
                  <rect
                    x="17"
                    y="6.5"
                    width="3"
                    height="13.5"
                    rx="1.2"
                    fill="#34d399"
                    opacity="0.9"
                  />
                  <path
                    d="M4.5 12.5C8.5 12 12.5 9.5 19.5 4.5"
                    stroke="url(#finlitLogoGrad)"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <circle cx="19.5" cy="4.5" r="1.75" fill="#34d399" />
                </svg>
              </span>
              <span>FinLit</span>
            </button>

            <nav
              aria-label="Workflow steps"
              className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] p-1 lg:flex"
            >
              {STEPS.map((step, index) => {
                const isCurrent = step.id === view;
                const isCompleted = index < activeStepIndex;
                return (
                  <span
                    key={step.id}
                    aria-current={isCurrent ? "step" : undefined}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[14px] transition ${
                      isCurrent
                        ? "border-white bg-white font-semibold text-zinc-950 shadow-[0_4px_16px_rgba(255,255,255,0.22)]"
                        : isCompleted
                          ? "border-emerald-400/35 bg-emerald-400/15 font-medium text-emerald-200"
                          : "border-white/10 bg-white/[0.04] font-medium text-zinc-300"
                    }`}
                  >
                    <span>{step.num}.</span>
                    <span>{step.label}</span>
                  </span>
                );
              })}
            </nav>

            <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
              <span className="hidden rounded-full border border-white/10 bg-[#181818] px-3 py-1.5 text-xs font-medium text-zinc-200 xl:inline-flex">
                SIP Co-Pilot
              </span>
              {user ? (
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <span
                    className="hidden max-w-[180px] truncate rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-medium text-emerald-200 sm:inline-flex sm:items-center sm:gap-1.5"
                    title={user.email ?? user.fullName ?? undefined}
                  >
                    <UserCheck size={13} className="shrink-0 text-emerald-300" />
                    <span className="truncate">{user.fullName ?? user.email ?? "Signed in"}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSignOutConfirmOpen(true)}
                    disabled={isSigningOut}
                    className="pill-glass inline-flex h-9 items-center gap-1.5 rounded-full border-white/20 px-3.5 text-xs font-medium text-white sm:h-10 sm:px-4 sm:text-sm"
                  >
                    <LogOut size={14} />
                    <span>{isSigningOut ? "Signing out..." : "Sign out"}</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => openAuthModal("signIn")}
                    className="pill-glass inline-flex h-9 items-center gap-1.5 rounded-full border-white/20 px-3 text-xs font-medium text-white sm:h-10 sm:px-4 sm:text-sm"
                  >
                    <LogIn size={14} />
                    <span>Sign in</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthModal("signUp")}
                    className="pill-primary inline-flex h-9 items-center rounded-full px-3 text-xs font-semibold shadow-[0_4px_18px_rgba(255,255,255,0.16)] sm:h-10 sm:px-5 sm:text-sm"
                  >
                    Create account
                  </button>
                </div>
              )}
            </div>
          </div>

          <nav
            aria-label="Mobile workflow steps"
            className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-1 border-t border-white/10 px-3 py-2.5 sm:grid sm:grid-cols-4 sm:gap-2 sm:px-6 lg:hidden"
          >
            {STEPS.map((step, index) => {
              const isCurrent = step.id === view;
              const isCompleted = index < activeStepIndex;
              return (
                <span
                  key={step.id}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-full border px-2 py-1.5 text-[11.5px] whitespace-nowrap transition sm:px-3 sm:text-xs ${
                    isCurrent
                      ? "border-white bg-white font-semibold text-zinc-950 shadow-[0_2px_10px_rgba(255,255,255,0.2)]"
                      : isCompleted
                        ? "border-emerald-400/35 bg-emerald-400/15 font-medium text-emerald-200"
                        : "border-white/10 bg-white/[0.04] font-medium text-zinc-300"
                  }`}
                >
                  <span>{step.num}.</span>
                  <span>{step.label}</span>
                </span>
              );
            })}
          </nav>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-3.5 py-5 sm:px-6 sm:py-9">
          {authBannerError && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
              <span>{authBannerError}</span>
              <button
                type="button"
                onClick={() => setAuthBannerError(null)}
                aria-label="Dismiss authentication message"
                className="shrink-0 text-rose-200 hover:text-white"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {view === "dashboard" &&
            (user ? (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-zinc-300">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                    <ShieldCheck size={12} />
                    {user.emailConfirmed ? "Verified account" : "Email unverified"}
                  </span>
                  <span>
                    Signed in as{" "}
                    <strong className="font-semibold text-white">
                      {user.fullName ?? user.email ?? "Investor"}
                    </strong>
                    .{" "}
                    {portfolioLoading && portfolio === null
                      ? "Syncing your personal portfolio..."
                      : "Your personal portfolio & goals are active."}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSignOutConfirmOpen(true)}
                  disabled={isSigningOut}
                  className="text-xs font-medium text-violet-300 hover:text-violet-200"
                >
                  Return to guest mode
                </button>
              </div>
            ) : (
              <div className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-white/80 bg-white p-4 text-zinc-900 shadow-[0_18px_45px_rgba(0,0,0,0.45)] sm:flex-row sm:items-center sm:px-6 sm:py-5">
                <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <span className="inline-flex shrink-0 items-center rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-800">
                    Guest demo
                  </span>
                  <p className="text-xs leading-relaxed text-zinc-700 sm:text-sm">
                    Explore all SIP scenarios freely. Create a free account when you want to save
                    personal investments and goals.
                  </p>
                </div>
                <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
                  <button
                    type="button"
                    onClick={() => openAuthModal("signIn")}
                    className="inline-flex h-10 w-full items-center justify-center rounded-full border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-900 transition hover:bg-zinc-100 sm:w-auto"
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => openAuthModal("signUp")}
                    className="inline-flex h-10 w-full items-center justify-center rounded-full bg-zinc-950 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 sm:w-auto"
                  >
                    Create account
                  </button>
                </div>
              </div>
            ))}

          <div key={view}>
            {view === "dashboard" &&
              (user ? (
                portfolioLoading && portfolio === null ? (
                  <section
                    aria-busy="true"
                    className="glass-panel flex flex-col items-center justify-center gap-3 rounded-2xl px-6 py-16 text-center"
                  >
                    <Loader2 size={26} className="animate-spin text-violet-300" />
                    <p className="text-sm font-semibold text-white">
                      Loading your personal portfolio...
                    </p>
                    <p className="text-xs text-zinc-400">
                      Fetching your saved financial goals and investments securely.
                    </p>
                  </section>
                ) : portfolioError && portfolio === null ? (
                  <section className="glass-panel rounded-2xl p-6 text-center">
                    <p className="text-sm font-semibold text-white">
                      Unable to load your personal portfolio
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">{portfolioError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        void loadPortfolioForUser(user.id);
                      }}
                      className="pill-primary mt-4 inline-flex h-10 items-center gap-2 rounded-full px-5 text-xs font-semibold"
                    >
                      <RotateCcw size={14} /> Try again
                    </button>
                  </section>
                ) : personalItems.length === 0 ? (
                  <PortfolioEmptyState
                    goals={portfolio?.goals ?? []}
                    onAddInvestment={() => {
                      setPortfolioStatus(null);
                      setPortfolioError(null);
                      setInvestmentModalOpen(true);
                    }}
                    onAddGoal={() => {
                      setPortfolioStatus(null);
                      setPortfolioError(null);
                      setGoalModalOpen(true);
                    }}
                    onDeleteGoal={requestDeleteGoal}
                    deletingGoalId={deletingGoalId}
                    statusMessage={portfolioStatus}
                    errorMessage={portfolioError}
                  />
                ) : (
                  <Dashboard
                    items={personalItems}
                    goals={portfolio?.goals ?? []}
                    isPersonal
                    onPause={(selectedFund) => {
                      setSelectedPersonalId(selectedFund.id);
                      setSelectedDecision(null);
                      setStepAmt(selectedFund.monthlySip);
                      resetAiResult();
                      setView("decision");
                    }}
                    onAddInvestment={() => {
                      setPortfolioStatus(null);
                      setPortfolioError(null);
                      setInvestmentModalOpen(true);
                    }}
                    onAddGoal={() => {
                      setPortfolioStatus(null);
                      setPortfolioError(null);
                      setGoalModalOpen(true);
                    }}
                    onDeleteInvestment={requestDeleteInvestment}
                    onDeleteGoal={requestDeleteGoal}
                    deletingInvestmentId={deletingInvestmentId}
                    deletingGoalId={deletingGoalId}
                    statusMessage={portfolioStatus}
                    errorMessage={portfolioError}
                  />
                )
              ) : (
                <Dashboard
                  items={SAMPLE_PORTFOLIO_ITEMS}
                  onPause={(selectedFund) => {
                    setSelectedSampleItem(selectedFund);
                    setSelectedDecision(null);
                    setStepAmt(selectedFund.monthlySip);
                    resetAiResult();
                    setView("decision");
                  }}
                />
              ))}
            {view === "decision" && (!user || activeItem !== null) && (
              <CoPilot
                fund={effectiveItem}
                durationMonths={effectiveDurationMonths}
                selectedDecision={selectedDecision}
                selectedRate={selectedRate}
                scenarioResults={scenarioResults}
                allRateResults={allRateResults}
                onSelectRate={handleSelectRate}
                onSelectDecision={(decision, amount) => {
                  if (decision !== selectedDecision) {
                    resetAiResult();
                  }
                  setSelectedDecision(decision);
                  setStepAmt(amount);
                  setView("impact");
                }}
                onBack={() => setView("dashboard")}
                onNext={() => setView("impact")}
              />
            )}
            {view === "impact" && (!user || activeItem !== null) && (
              <GoalImpact
                fund={effectiveItem}
                goalContext={combinedGoalContext}
                selectedDecision={activeDecision}
                selectedRate={selectedRate}
                durationMonths={effectiveDurationMonths}
                scenarioResults={scenarioResults}
                allRateResults={allRateResults}
                trajectory={trajectory}
                aiState={aiState}
                aiDisabledReason={personalAiDisabledReason}
                personalQuota={
                  effectiveItem.source === "personal"
                    ? {
                        remaining: personalAiQuota.remaining,
                        retryAfterAt: personalAiQuota.retryAfterAt,
                        isBlocked: isPersonalQuotaBlocked,
                      }
                    : null
                }
                onCustomQuestionChange={(customQuestion) =>
                  setAiState((prev) => ({ ...prev, customQuestion }))
                }
                onExplain={() => {
                  void handleExplainDecision();
                }}
                onSelectRate={handleSelectRate}
                onBack={() => setView("decision")}
                onConfirm={() => setView("confirmation")}
              />
            )}
            {view === "confirmation" && (!user || activeItem !== null) && (
              <Resolution
                fund={effectiveItem}
                goalContext={combinedGoalContext}
                decision={activeDecision}
                stepAmt={stepAmt}
                selectedResult={scenarioResults[activeDecision]}
                onBack={() => setView("impact")}
                onReset={() => setView("dashboard")}
              />
            )}
          </div>
        </main>

        <footer className="mx-auto w-full max-w-5xl px-3.5 pt-2 pb-10 sm:px-6 sm:pb-12">
          <FeedbackSection key={`${user?.id ?? "guest"}-${feedbackResetCounter}`} />
        </footer>
      </div>

      {user && (
        <>
          <GoalFormModal
            open={goalModalOpen}
            onClose={() => setGoalModalOpen(false)}
            onCreateGoal={handleCreateGoal}
          />
          <InvestmentFormModal
            open={investmentModalOpen}
            goals={portfolio?.goals ?? []}
            onClose={() => setInvestmentModalOpen(false)}
            onCreateInvestment={handleCreateInvestment}
            onSwitchToCreateGoal={() => setGoalModalOpen(true)}
          />
        </>
      )}

      <AuthModal
        isOpen={authModalOpen}
        initialMode={authModalMode}
        initialStep={authModalStep}
        initialRecoveryEmail={recoveryEmail}
        resetKey={authResetCounter}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthModalStep(undefined);
          setRecoveryEmail(null);
        }}
        onCompleteRecovery={cleanupRecoverySession}
        onCancelRecovery={async () => {
          await cleanupRecoverySession();
          setAuthModalStep(undefined);
          setRecoveryEmail(null);
        }}
        onAuthenticated={(signedInUser) => {
          passwordRecoveryActiveRef.current = false;
          setRecoveryEmail(null);
          setAuthModalStep(undefined);
          setUser(signedInUser);
          setAuthBannerError(null);
        }}
      />

      {signOutConfirmOpen && user && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"
          role="presentation"
          onClick={() => {
            if (!isSigningOut) {
              setSignOutConfirmOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sign-out-dialog-title"
            aria-describedby="sign-out-dialog-desc"
            className="glass-panel relative w-full max-w-sm rounded-2xl p-5 sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="sign-out-dialog-title" className="text-lg font-semibold text-white">
              Are you sure you want to sign out?
            </h2>
            <p id="sign-out-dialog-desc" className="mt-2 text-xs leading-relaxed text-zinc-300">
              Signing out ends your current session and returns you to guest mode with the sample
              dashboard.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setSignOutConfirmOpen(false)}
                disabled={isSigningOut}
                className="pill-glass inline-flex h-10 items-center justify-center rounded-full px-4 text-xs font-medium text-zinc-200 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleSignOut();
                }}
                disabled={isSigningOut}
                className="pill-primary inline-flex h-10 items-center justify-center rounded-full px-5 text-xs font-semibold disabled:opacity-60"
              >
                {isSigningOut ? "Signing out..." : "Sign out"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteConfirmTarget && user && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm"
          role="presentation"
          onClick={closeDeleteConfirmDialog}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-confirm-title"
            aria-describedby="delete-confirm-desc"
            className="glass-panel relative w-full max-w-md rounded-2xl p-5 sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="delete-confirm-title" className="text-lg font-semibold text-white">
              {deleteConfirmTarget.kind === "investment"
                ? `Delete investment "${deleteConfirmTarget.name}"?`
                : `Delete financial goal "${deleteConfirmTarget.name}"?`}
            </h2>
            <p id="delete-confirm-desc" className="mt-2 text-xs leading-relaxed text-zinc-300">
              {deleteConfirmTarget.kind === "investment"
                ? "This investment will be permanently deleted. This action cannot be undone."
                : "This financial goal will be permanently deleted. This action cannot be undone."}
            </p>
            {deleteConfirmTarget.kind === "goal" && (
              <p className="mt-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs leading-relaxed text-zinc-200">
                Investments linked to this goal will NOT be deleted. They will remain in the
                portfolio but become unlinked from the deleted goal
                {deleteConfirmTarget.linkedInvestmentCount
                  ? ` (${deleteConfirmTarget.linkedInvestmentCount} currently linked)`
                  : ""}
                .
              </p>
            )}
            {deleteConfirmError && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {deleteConfirmError}
              </div>
            )}
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                ref={cancelDeleteBtnRef}
                type="button"
                onClick={closeDeleteConfirmDialog}
                disabled={isDeletingPortfolioItem}
                className="pill-glass inline-flex h-10 items-center justify-center rounded-full px-4 text-xs font-medium text-zinc-200 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleConfirmDelete();
                }}
                disabled={isDeletingPortfolioItem}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-rose-400/40 bg-rose-500 px-5 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isDeletingPortfolioItem ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Deleting...
                  </>
                ) : (
                  "Delete"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Resolution({
  fund,
  goalContext = null,
  decision,
  stepAmt,
  selectedResult,
  onBack,
  onReset,
}: {
  fund: PortfolioItem;
  goalContext?: CombinedGoalContext | null | undefined;
  decision: SipScenarioId;
  stepAmt: number;
  selectedResult: SipScenarioResult;
  onBack: () => void;
  onReset: () => void;
}) {
  const isCombinedGoal = Boolean(goalContext && goalContext.linkedInvestmentCount > 1);
  const originalSip = fund.monthlySip;
  const currentValue = isCombinedGoal ? goalContext!.combinedCurrentValue : fund.currentValue;
  const totalCorpus = Math.max(1, selectedResult.projectedCorpus);
  const startPct = selectedResult.projectedCorpus > 0 ? (currentValue / totalCorpus) * 100 : 0;
  const contribPct =
    selectedResult.projectedCorpus > 0
      ? (selectedResult.totalContributions / totalCorpus) * 100
      : 0;
  const gainsPct =
    selectedResult.projectedCorpus > 0 ? Math.max(0, 100 - startPct - contribPct) : 0;

  const message =
    decision === "continue"
      ? `Your SIP will continue at ${inr(originalSip)} per month.`
      : decision === "reduce"
        ? `Your next monthly SIP is reduced to ${inr(stepAmt)} for 1 month, then returns to ${inr(originalSip)} per month.`
        : decision === "skip"
          ? `Your next SIP instalment will be skipped, then resumes at ${inr(originalSip)} per month.`
          : `Your SIP is paused for 3 months, then resumes at ${inr(originalSip)} per month.`;

  return (
    <div className="finlit-enter glass-panel mx-auto flex max-w-2xl flex-col items-center rounded-2xl px-4 py-7 text-center sm:px-10 sm:py-10">
      {decision === "pause" || decision === "skip" ? (
        <div className="grid h-16 w-16 place-items-center rounded-full border border-white/15 bg-white/5 sm:h-20 sm:w-20">
          <CalendarClock size={34} className="text-amber-300" />
        </div>
      ) : (
        <div className="grid h-16 w-16 place-items-center rounded-full border border-emerald-400/30 bg-emerald-400/15 animate-in zoom-in duration-500 sm:h-20 sm:w-20">
          <CheckCircle2 size={38} className="text-emerald-400" />
        </div>
      )}

      <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-violet-300">
        Confirmation
      </p>
      <h1 className="mt-2 max-w-md text-xl font-semibold tracking-tight text-white sm:text-3xl">
        {message}
      </h1>
      <p className="mt-2 text-xs text-zinc-300 sm:text-sm">
        {fund.name} · {fund.goal.isLinked ? `${fund.goal.name} goal` : "No linked goal"}
      </p>
      {isCombinedGoal && (
        <p className="mt-2 rounded-xl border border-violet-400/25 bg-violet-500/10 px-3.5 py-2 text-xs text-violet-100">
          Combined goal projection ({goalContext!.linkedInvestmentCount} linked investments): other
          linked SIPs continue at {inr(goalContext!.siblingMonthlySip)}/mo.
        </p>
      )}

      {/* Corpus Breakdown Infographic */}
      <div className="mt-6 w-full rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-zinc-300">
            Projected corpus at {Math.round(selectedResult.annualReturnRate * 100)}% assumed return
          </span>
          <b className="text-base text-white">{inr(selectedResult.projectedCorpus)}</b>
        </div>

        <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="bg-sky-400"
            style={{ width: `${startPct}%` }}
            title={`Starting corpus: ${inr(currentValue)}`}
          />
          <div
            className="bg-violet-400"
            style={{ width: `${contribPct}%` }}
            title={`Future contributions: ${inr(selectedResult.totalContributions)}`}
          />
          <div
            className="bg-emerald-400"
            style={{ width: `${gainsPct}%` }}
            title={`Estimated gains: ${inr(selectedResult.estimatedGains)}`}
          />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3">
          <div className="flex items-center justify-between sm:block">
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <span className="h-2 w-2 rounded-full bg-sky-400" /> Starting
            </span>
            <p className="font-semibold text-white">{inr(currentValue)}</p>
          </div>
          <div className="flex items-center justify-between sm:block">
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <span className="h-2 w-2 rounded-full bg-violet-400" /> Contributions
            </span>
            <p className="font-semibold text-white">{inr(selectedResult.totalContributions)}</p>
          </div>
          <div className="flex items-center justify-between sm:block">
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Est. Gains
            </span>
            <p className="font-semibold text-emerald-400">{inr(selectedResult.estimatedGains)}</p>
          </div>
        </div>
      </div>

      <div className="mt-7 flex w-full flex-col-reverse items-stretch justify-center gap-2.5 sm:mt-8 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
        <button
          type="button"
          onClick={onBack}
          className="pill-glass inline-flex h-11 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-medium sm:w-auto"
        >
          <ArrowLeft size={16} /> Back to Goal Impact
        </button>
        <button
          type="button"
          onClick={onReset}
          className="pill-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold sm:w-auto"
        >
          <ArrowLeft size={16} /> Return to Dashboard
        </button>
      </div>
    </div>
  );
}
