import { getAuthenticatedUser } from "@/lib/auth.server";
import type { AuthenticatedUser } from "@/lib/auth.types";
import {
  type CreateFinancialGoalInput,
  type CreateInvestmentInput,
  type DeleteGoalInput,
  type DeleteInvestmentInput,
  type FinancialGoal,
  type InvestmentRecord,
  type PortfolioMutationResult,
  type UserPortfolio,
  createFinancialGoalSchema,
  createInvestmentSchema,
  deleteGoalSchema,
  deleteInvestmentSchema,
} from "@/lib/portfolio.types";
import { createSupabaseServerClient } from "@/lib/supabase.server";
import type { SupabaseClient } from "@supabase/supabase-js";

type FinancialGoalRow = {
  id: string;
  user_id: string;
  name: string;
  target_corpus: number | string;
  duration_months: number;
  created_at: string;
  updated_at: string;
};

type InvestmentRow = {
  id: string;
  user_id: string;
  goal_id: string | null;
  fund_name: string;
  amfi_code: string | null;
  category: string | null;
  risk_level: string | null;
  current_value: number | string;
  invested_amount: number | string;
  monthly_sip: number | string;
  sip_day: number | null;
  created_at: string;
  updated_at: string;
};

function mapGoalRow(row: FinancialGoalRow): FinancialGoal {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    targetCorpus: Number(row.target_corpus),
    durationMonths: Number(row.duration_months),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapInvestmentRow(row: InvestmentRow): InvestmentRecord {
  return {
    id: row.id,
    userId: row.user_id,
    goalId: row.goal_id,
    fundName: row.fund_name,
    amfiCode: row.amfi_code,
    category: row.category,
    riskLevel: row.risk_level,
    currentValue: Number(row.current_value),
    investedAmount: Number(row.invested_amount),
    monthlySip: Number(row.monthly_sip),
    sipDay: row.sip_day !== null ? Number(row.sip_day) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function extractFirstZodError(issues: readonly { message: string }[]): string {
  return issues[0]?.message ?? "Please check your inputs and try again.";
}

type AuthenticatedSupabaseContext =
  { ok: true; supabase: SupabaseClient; user: AuthenticatedUser } | { ok: false; error: string };

async function getAuthenticatedSupabaseContext(
  unauthenticatedMessage: string,
): Promise<AuthenticatedSupabaseContext> {
  let supabase: SupabaseClient;
  try {
    supabase = createSupabaseServerClient();
  } catch {
    return { ok: false, error: "Supabase is not configured in this environment." };
  }

  const user = await getAuthenticatedUser(supabase);
  if (!user) {
    return { ok: false, error: unauthenticatedMessage };
  }

  return { ok: true, supabase, user };
}

export type AuthenticatedPortfolioSession =
  | {
      ok: true;
      supabase: SupabaseClient;
      user: AuthenticatedUser;
      portfolio: UserPortfolio;
    }
  | {
      ok: false;
      reason: "unauthenticated" | "config_error" | "fetch_error";
      error: string;
    };

export async function getAuthenticatedPortfolioSession(
  supabaseClient?: SupabaseClient,
): Promise<AuthenticatedPortfolioSession> {
  let supabase: SupabaseClient;
  try {
    supabase = supabaseClient ?? createSupabaseServerClient();
  } catch {
    return {
      ok: false,
      reason: "config_error",
      error: "Supabase is not configured in this environment.",
    };
  }

  const user = await getAuthenticatedUser(supabase);
  if (!user) {
    return {
      ok: false,
      reason: "unauthenticated",
      error: "Please sign in to view your portfolio.",
    };
  }

  const [goalsResult, investmentsResult] = await Promise.all([
    supabase
      .from("financial_goals")
      .select("id, user_id, name, target_corpus, duration_months, created_at, updated_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("investments")
      .select(
        "id, user_id, goal_id, fund_name, amfi_code, category, risk_level, current_value, invested_amount, monthly_sip, sip_day, created_at, updated_at",
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: true }),
  ]);

  if (goalsResult.error || investmentsResult.error) {
    return {
      ok: false,
      reason: "fetch_error",
      error: "Unable to load your personal portfolio right now.",
    };
  }

  const goals = ((goalsResult.data ?? []) as FinancialGoalRow[]).map(mapGoalRow);
  const investments = ((investmentsResult.data ?? []) as InvestmentRow[]).map(mapInvestmentRow);

  return {
    ok: true,
    supabase,
    user,
    portfolio: { goals, investments },
  };
}

export async function getUserPortfolioForCurrentUser(): Promise<UserPortfolio | null> {
  const session = await getAuthenticatedPortfolioSession();
  if (!session.ok) {
    if (session.reason === "fetch_error") {
      throw new Error(session.error);
    }
    return null;
  }

  return session.portfolio;
}

export async function createFinancialGoalForUser(
  rawInput: CreateFinancialGoalInput,
): Promise<PortfolioMutationResult<FinancialGoal>> {
  const parsed = createFinancialGoalSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { data: null, error: extractFirstZodError(parsed.error.issues) };
  }

  const ctx = await getAuthenticatedSupabaseContext("Please sign in to create a financial goal.");
  if (!ctx.ok) {
    return { data: null, error: ctx.error };
  }

  const { data, error } = await ctx.supabase
    .from("financial_goals")
    .insert({
      user_id: ctx.user.id,
      name: parsed.data.name,
      target_corpus: parsed.data.targetCorpus,
      duration_months: parsed.data.durationMonths,
    })
    .select("id, user_id, name, target_corpus, duration_months, created_at, updated_at")
    .single();

  if (error || !data) {
    return { data: null, error: "Could not save your financial goal. Please try again." };
  }

  return { data: mapGoalRow(data as FinancialGoalRow), error: null };
}

export async function createInvestmentForUser(
  rawInput: CreateInvestmentInput,
): Promise<PortfolioMutationResult<InvestmentRecord>> {
  const parsed = createInvestmentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { data: null, error: extractFirstZodError(parsed.error.issues) };
  }

  const ctx = await getAuthenticatedSupabaseContext("Please sign in to add an investment.");
  if (!ctx.ok) {
    return { data: null, error: ctx.error };
  }

  if (parsed.data.goalId !== null) {
    const goalCheck = await ctx.supabase
      .from("financial_goals")
      .select("id")
      .eq("id", parsed.data.goalId)
      .eq("user_id", ctx.user.id)
      .maybeSingle();

    if (goalCheck.error || !goalCheck.data) {
      return {
        data: null,
        error: "The selected financial goal was not found for your account.",
      };
    }
  }

  const { data, error } = await ctx.supabase
    .from("investments")
    .insert({
      user_id: ctx.user.id,
      goal_id: parsed.data.goalId,
      fund_name: parsed.data.fundName,
      amfi_code: parsed.data.amfiCode,
      category: parsed.data.category,
      risk_level: parsed.data.riskLevel,
      current_value: parsed.data.currentValue,
      invested_amount: parsed.data.investedAmount,
      monthly_sip: parsed.data.monthlySip,
      sip_day: parsed.data.sipDay,
    })
    .select(
      "id, user_id, goal_id, fund_name, amfi_code, category, risk_level, current_value, invested_amount, monthly_sip, sip_day, created_at, updated_at",
    )
    .single();

  if (error || !data) {
    return { data: null, error: "Could not save your investment. Please try again." };
  }

  return { data: mapInvestmentRow(data as InvestmentRow), error: null };
}

export async function deleteFinancialGoalForUser(
  rawInput: DeleteGoalInput,
): Promise<PortfolioMutationResult<{ id: string }>> {
  const parsed = deleteGoalSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { data: null, error: extractFirstZodError(parsed.error.issues) };
  }

  const ctx = await getAuthenticatedSupabaseContext(
    "Please sign in to manage your financial goals.",
  );
  if (!ctx.ok) {
    return { data: null, error: ctx.error };
  }

  const { data, error } = await ctx.supabase
    .from("financial_goals")
    .delete()
    .eq("id", parsed.data.goalId)
    .eq("user_id", ctx.user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return { data: null, error: "Could not remove this financial goal. Please try again." };
  }
  if (!data) {
    return { data: null, error: "This financial goal was not found for your account." };
  }

  return { data: { id: (data as { id: string }).id }, error: null };
}

export async function deleteInvestmentForUser(
  rawInput: DeleteInvestmentInput,
): Promise<PortfolioMutationResult<{ id: string }>> {
  const parsed = deleteInvestmentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { data: null, error: extractFirstZodError(parsed.error.issues) };
  }

  const ctx = await getAuthenticatedSupabaseContext("Please sign in to manage your investments.");
  if (!ctx.ok) {
    return { data: null, error: ctx.error };
  }

  const { data, error } = await ctx.supabase
    .from("investments")
    .delete()
    .eq("id", parsed.data.investmentId)
    .eq("user_id", ctx.user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return { data: null, error: "Could not remove this investment. Please try again." };
  }
  if (!data) {
    return { data: null, error: "This investment was not found for your account." };
  }

  return { data: { id: (data as { id: string }).id }, error: null };
}
