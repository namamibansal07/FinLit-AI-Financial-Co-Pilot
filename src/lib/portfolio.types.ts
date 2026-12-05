import { z } from "zod";
import { FUNDS, type Fund, num } from "@/lib/funds";
import { ILLUSTRATIVE_DURATION_MONTHS } from "@/lib/sip-charts";
import { buildCombinedGoalSimulationInput } from "@/lib/sip-engine";

export const DEFAULT_UNLINKED_HORIZON_MONTHS = ILLUSTRATIVE_DURATION_MONTHS;
export const MAX_MONETARY_AMOUNT = 9_999_999_999_999.99;

export type FinancialGoal = {
  id: string;
  userId: string;
  name: string;
  targetCorpus: number;
  durationMonths: number;
  createdAt: string;
  updatedAt: string;
};

export type InvestmentRecord = {
  id: string;
  userId: string;
  goalId: string | null;
  fundName: string;
  amfiCode: string | null;
  category: string | null;
  riskLevel: string | null;
  currentValue: number;
  investedAmount: number;
  monthlySip: number;
  sipDay: number | null;
  createdAt: string;
  updatedAt: string;
};

export type UserPortfolio = {
  goals: FinancialGoal[];
  investments: InvestmentRecord[];
};

export type PortfolioItemGoal = {
  id: string | null;
  name: string;
  target: number;
  durationMonths: number;
  isLinked: boolean;
};

export type PortfolioItem = {
  id: string;
  source: "sample" | "personal";
  name: string;
  sampleFundCode: number | null;
  amfiCode: string | null;
  category: string;
  risk: string;
  currentValue: number;
  investedAmount: number;
  monthlySip: number;
  sipDay: number | null;
  dateLabel: string;
  returnsLabel: string;
  goal: PortfolioItemGoal;
};

const optionalTrimmedNullableString = (maxLength: number, minWhenPresent = 0) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null) return null;
      if (typeof value === "string") {
        const trimmed = value.trim();
        return trimmed.length === 0 ? null : trimmed;
      }
      return value;
    },
    z
      .string()
      .max(maxLength)
      .refine((val) => val.length >= minWhenPresent, {
        message: `Must be at least ${minWhenPresent} character(s).`,
      })
      .nullable(),
  );

const optionalUuidNullable = z.preprocess((value) => {
  if (value === undefined || value === null) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  }
  return value;
}, z.string().uuid("Please select a valid financial goal.").nullable());

const requiredFiniteNumberSchema = (
  label: string,
  configure: (schema: z.ZodNumber) => z.ZodNumber,
) =>
  z.preprocess(
    (value) => {
      if (typeof value === "number") {
        return value;
      }
      if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed.length === 0) {
          return undefined;
        }
        return Number(trimmed);
      }
      return value;
    },
    configure(
      z
        .number({
          required_error: `${label} is required.`,
          invalid_type_error: `${label} must be a valid number.`,
        })
        .finite(`${label} must be finite.`),
    ),
  );

const nonNegativeAmountSchema = (label: string) =>
  requiredFiniteNumberSchema(label, (schema) =>
    schema
      .min(0, `${label} cannot be negative.`)
      .max(MAX_MONETARY_AMOUNT, `${label} exceeds the supported maximum.`),
  );

export const createFinancialGoalSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Goal name is required.")
    .max(120, "Goal name must be 120 characters or fewer."),
  targetCorpus: requiredFiniteNumberSchema("Target amount", (schema) =>
    schema
      .gt(0, "Target amount must be greater than ₹0.")
      .max(MAX_MONETARY_AMOUNT, "Target amount exceeds the supported maximum."),
  ),
  durationMonths: requiredFiniteNumberSchema("Duration", (schema) =>
    schema
      .int("Duration must be a whole number of months.")
      .min(1, "Duration must be at least 1 month.")
      .max(1200, "Duration cannot exceed 1,200 months (100 years)."),
  ),
});

export const createInvestmentSchema = z.object({
  fundName: z
    .string()
    .trim()
    .min(1, "Fund or investment name is required.")
    .max(160, "Fund name must be 160 characters or fewer."),
  goalId: optionalUuidNullable,
  amfiCode: optionalTrimmedNullableString(32, 1),
  category: optionalTrimmedNullableString(80),
  riskLevel: optionalTrimmedNullableString(40),
  currentValue: nonNegativeAmountSchema("Current value"),
  investedAmount: nonNegativeAmountSchema("Invested amount"),
  monthlySip: nonNegativeAmountSchema("Monthly SIP"),
  sipDay: z.preprocess(
    (value) => {
      if (value === undefined || value === null) return null;
      if (typeof value === "string") {
        const trimmed = value.trim();
        return trimmed.length === 0 ? null : Number(trimmed);
      }
      return value;
    },
    z
      .number({ invalid_type_error: "SIP day must be a number between 1 and 28." })
      .finite("SIP day must be finite.")
      .int("SIP day must be a whole day.")
      .min(1, "SIP day must be between 1 and 28.")
      .max(28, "SIP day must be between 1 and 28.")
      .nullable(),
  ),
});

export const deleteGoalSchema = z.object({
  goalId: z.string().uuid("Invalid goal identifier."),
});

export const deleteInvestmentSchema = z.object({
  investmentId: z.string().uuid("Invalid investment identifier."),
});

export type CreateFinancialGoalInput = z.infer<typeof createFinancialGoalSchema>;
export type CreateInvestmentInput = z.infer<typeof createInvestmentSchema>;
export type DeleteGoalInput = z.infer<typeof deleteGoalSchema>;
export type DeleteInvestmentInput = z.infer<typeof deleteInvestmentSchema>;

export type PortfolioMutationResult<T> = {
  data: T | null;
  error: string | null;
};

function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function formatReturnPercentageLabel(currentValue: number, investedAmount: number): string {
  if (!Number.isFinite(investedAmount) || investedAmount <= 0) {
    return "0.0%";
  }
  const pct = ((currentValue - investedAmount) / investedAmount) * 100;
  const rounded = pct.toFixed(1);
  return pct >= 0 ? `+${rounded}%` : `${rounded}%`;
}

export function isSampleFund(item: PortfolioItem | Fund): item is Fund {
  return "code" in item && typeof item.code === "number";
}

export function fundToPortfolioItem(fund: Fund): PortfolioItem {
  return {
    id: `sample-${fund.code}`,
    source: "sample",
    name: fund.name,
    sampleFundCode: fund.code,
    amfiCode: String(fund.code),
    category: fund.category,
    risk: fund.risk,
    currentValue: num(fund.current),
    investedAmount: num(fund.invested),
    monthlySip: num(fund.sip),
    sipDay: null,
    dateLabel: fund.date,
    returnsLabel: fund.returns,
    goal: {
      id: null,
      name: fund.goal.name,
      target: fund.goal.target,
      durationMonths: ILLUSTRATIVE_DURATION_MONTHS,
      isLinked: true,
    },
  };
}

export function sampleFundsToPortfolioItems(): PortfolioItem[] {
  return FUNDS.map(fundToPortfolioItem);
}

export function userPortfolioToItems(portfolio: UserPortfolio): PortfolioItem[] {
  const goalsById = new Map(portfolio.goals.map((goal) => [goal.id, goal]));

  return portfolio.investments.map((investment) => {
    const linkedGoal = investment.goalId ? (goalsById.get(investment.goalId) ?? null) : null;
    return {
      id: investment.id,
      source: "personal",
      name: investment.fundName,
      sampleFundCode: null,
      amfiCode: investment.amfiCode,
      category: investment.category ?? "Personal Investment",
      risk: investment.riskLevel ?? "Unspecified risk",
      currentValue: investment.currentValue,
      investedAmount: investment.investedAmount,
      monthlySip: investment.monthlySip,
      sipDay: investment.sipDay,
      dateLabel:
        investment.sipDay !== null
          ? `SIP: ${formatOrdinalDay(investment.sipDay)}`
          : "No SIP day set",
      returnsLabel: formatReturnPercentageLabel(investment.currentValue, investment.investedAmount),
      goal: linkedGoal
        ? {
            id: linkedGoal.id,
            name: linkedGoal.name,
            target: linkedGoal.targetCorpus,
            durationMonths: linkedGoal.durationMonths,
            isLinked: true,
          }
        : {
            id: null,
            name: "No linked goal",
            target: 0,
            durationMonths: DEFAULT_UNLINKED_HORIZON_MONTHS,
            isLinked: false,
          },
    };
  });
}

export function normalizePortfolioItem(item: PortfolioItem | Fund): PortfolioItem {
  return isSampleFund(item) ? fundToPortfolioItem(item) : item;
}

export function formatDurationLabel(durationMonths: number): string {
  if (durationMonths < 12) {
    return `${durationMonths} month${durationMonths === 1 ? "" : "s"}`;
  }
  const years = durationMonths / 12;
  if (Number.isInteger(years)) {
    return `${years} year${years === 1 ? "" : "s"} (${durationMonths} months)`;
  }
  return `${durationMonths} months`;
}

export type GoalPortfolioSummary = {
  goal: FinancialGoal;
  linkedInvestmentIds: string[];
  linkedInvestmentCount: number;
  combinedCurrentValue: number;
  combinedInvestedAmount: number;
  combinedMonthlySip: number;
  progressPercentage: number;
};

/**
 * Aggregates personal investments by linked `goalId` without double-counting
 * and without including unlinked investments.
 */
export function summarizePortfolioGoals(portfolio: UserPortfolio): GoalPortfolioSummary[] {
  const byGoalId = new Map<
    string,
    {
      ids: string[];
      currentValue: number;
      investedAmount: number;
      monthlySip: number;
    }
  >();
  const seenInvestmentIds = new Set<string>();

  for (const investment of portfolio.investments) {
    if (seenInvestmentIds.has(investment.id)) continue;
    seenInvestmentIds.add(investment.id);
    if (!investment.goalId) continue;

    const existing = byGoalId.get(investment.goalId) ?? {
      ids: [],
      currentValue: 0,
      investedAmount: 0,
      monthlySip: 0,
    };
    existing.ids.push(investment.id);
    existing.currentValue += investment.currentValue;
    existing.investedAmount += investment.investedAmount;
    existing.monthlySip += investment.monthlySip;
    byGoalId.set(investment.goalId, existing);
  }

  return portfolio.goals.map((goal) => {
    const agg = byGoalId.get(goal.id);
    const linkedInvestmentCount = agg?.ids.length ?? 0;
    const combinedCurrentValue = agg?.currentValue ?? 0;
    const progressPercentage =
      linkedInvestmentCount > 0 && goal.targetCorpus > 0
        ? Math.min(100, Math.round((combinedCurrentValue / goal.targetCorpus) * 100))
        : 0;

    return {
      goal,
      linkedInvestmentIds: agg?.ids ?? [],
      linkedInvestmentCount,
      combinedCurrentValue,
      combinedInvestedAmount: agg?.investedAmount ?? 0,
      combinedMonthlySip: agg?.monthlySip ?? 0,
      progressPercentage,
    };
  });
}

export type CombinedGoalContext = {
  goalId: string;
  goalName: string;
  targetCorpus: number;
  durationMonths: number;
  linkedInvestmentCount: number;
  combinedCurrentValue: number;
  combinedMonthlySip: number;
  siblingMonthlySip: number;
  selectedInvestmentId: string;
  selectedFundName: string;
  selectedCurrentValue: number;
  selectedMonthlySip: number;
};

/**
 * Builds combined goal context for a selected personal investment linked to a financial goal.
 * Returns `null` for sample items or unlinked personal investments.
 */
export function buildCombinedGoalContext(
  portfolio: UserPortfolio | null | undefined,
  selectedItem: PortfolioItem | null | undefined,
): CombinedGoalContext | null {
  if (
    !portfolio ||
    !selectedItem ||
    selectedItem.source !== "personal" ||
    !selectedItem.goal.isLinked ||
    !selectedItem.goal.id
  ) {
    return null;
  }

  const goal = portfolio.goals.find((candidate) => candidate.id === selectedItem.goal.id);
  if (!goal) {
    return null;
  }

  const linkedInvestments = portfolio.investments.filter(
    (investment) => investment.goalId === goal.id,
  );
  if (!linkedInvestments.some((investment) => investment.id === selectedItem.id)) {
    return null;
  }

  const setup = buildCombinedGoalSimulationInput({
    investments: linkedInvestments.map((investment) => ({
      id: investment.id,
      currentValue: investment.currentValue,
      monthlySip: investment.monthlySip,
    })),
    selectedInvestmentId: selectedItem.id,
    durationMonths: goal.durationMonths,
    targetCorpus: goal.targetCorpus,
  });

  return {
    goalId: goal.id,
    goalName: goal.name,
    targetCorpus: goal.targetCorpus,
    durationMonths: goal.durationMonths,
    linkedInvestmentCount: linkedInvestments.length,
    combinedCurrentValue: setup.combinedCurrentValue,
    combinedMonthlySip: setup.combinedMonthlySip,
    siblingMonthlySip: setup.siblingMonthlySip,
    selectedInvestmentId: selectedItem.id,
    selectedFundName: selectedItem.name,
    selectedCurrentValue: selectedItem.currentValue,
    selectedMonthlySip: selectedItem.monthlySip,
  };
}
