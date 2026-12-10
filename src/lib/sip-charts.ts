import { ArrowDownRight, CircleCheck, Pause, SkipForward } from "lucide-react";
import { inr } from "@/lib/funds";
import {
  DEFAULT_RETURN_RATES,
  SAMPLE_INVESTOR_INPUT,
  SIP_SCENARIO_IDS,
  compareScenariosForRate,
  type SipScenarioId,
  type SipScenarioResult,
  type SipSimulationInput,
} from "@/lib/sip-engine";

export const ILLUSTRATIVE_DURATION_MONTHS = SAMPLE_INVESTOR_INPUT.durationMonths;
export const DEFAULT_ANNUAL_RATE = DEFAULT_RETURN_RATES[1];

export const SCENARIO_META: Record<
  SipScenarioId,
  {
    label: string;
    title: string;
    shortTitle: string;
    buttonLabel: string;
    summary: string;
    icon: typeof CircleCheck;
  }
> = {
  continue: {
    label: "Option A",
    title: "Continue",
    shortTitle: "Continue",
    buttonLabel: "Continue my SIP",
    summary: "Keep investing your original monthly SIP without interruption.",
    icon: CircleCheck,
  },
  reduce: {
    label: "Option B",
    title: "Reduce",
    shortTitle: "Reduce (1 mo)",
    buttonLabel: "Reduce next month (50%)",
    summary: "Lower your next monthly instalment by 50%, then restore the original SIP.",
    icon: ArrowDownRight,
  },
  skip: {
    label: "Option C",
    title: "Skip",
    shortTitle: "Skip (1 mo)",
    buttonLabel: "Skip this instalment",
    summary: "Skip only the next monthly instalment, then resume the original SIP.",
    icon: SkipForward,
  },
  pause: {
    label: "Option D",
    title: "Pause",
    shortTitle: "Pause (3 mo)",
    buttonLabel: "Pause my SIP anyway",
    summary: "Pause the next 3 monthly instalments, then resume the original SIP.",
    icon: Pause,
  },
};

export type ScenarioCardData = {
  id: SipScenarioId;
  label: string;
  title: string;
  shortTitle: string;
  buttonLabel: string;
  cadence: string;
  cadenceNote?: string;
  total: number;
  difference: number;
  result: SipScenarioResult;
  icon: typeof CircleCheck;
};

function getCadenceText(
  id: SipScenarioId,
  monthlySip: number,
  durationMonths?: number,
  siblingMonthlySip = 0,
): { cadence: string; cadenceNote?: string } {
  const effectivePauseMonths =
    durationMonths !== undefined ? Math.min(3, Math.max(1, durationMonths)) : 3;
  const siblingSuffix = siblingMonthlySip > 0 ? ` (+${inr(siblingMonthlySip)}/mo siblings)` : "";

  switch (id) {
    case "continue":
      return {
        cadence: `${inr(monthlySip)} / month`,
        ...(siblingMonthlySip > 0 ? { cadenceNote: `+${inr(siblingMonthlySip)}/mo siblings` } : {}),
      };
    case "reduce":
      return {
        cadence: `${inr(monthlySip / 2)} for 1 month`,
        cadenceNote: `then ${inr(monthlySip)} / month${siblingSuffix}`,
      };
    case "skip":
      return {
        cadence: `${inr(0)} next instalment`,
        cadenceNote: `then ${inr(monthlySip)} / month${siblingSuffix}`,
      };
    case "pause": {
      const pauseLabel = `${inr(0)} for ${effectivePauseMonths} month${effectivePauseMonths === 1 ? "" : "s"}`;
      if (durationMonths !== undefined && durationMonths <= effectivePauseMonths) {
        return siblingMonthlySip > 0
          ? { cadence: pauseLabel, cadenceNote: `+${inr(siblingMonthlySip)}/mo siblings` }
          : { cadence: pauseLabel };
      }
      return {
        cadence: pauseLabel,
        cadenceNote: `then ${inr(monthlySip)} / month${siblingSuffix}`,
      };
    }
  }
}

export function formatScenarioCards(
  monthlySip: number,
  byScenario: Record<SipScenarioId, SipScenarioResult>,
  options?: {
    durationMonths?: number | undefined;
    siblingMonthlySip?: number | undefined;
  },
): ScenarioCardData[] {
  return SIP_SCENARIO_IDS.map((id) => {
    const result = byScenario[id];
    const meta = SCENARIO_META[id];
    const cadenceText = getCadenceText(
      id,
      monthlySip,
      options?.durationMonths,
      options?.siblingMonthlySip ?? 0,
    );

    return {
      id,
      label: meta.label,
      title: meta.title,
      shortTitle: meta.shortTitle,
      buttonLabel: meta.buttonLabel,
      ...cadenceText,
      total: result.totalContributions,
      difference: result.differenceVsContinue,
      result,
      icon: meta.icon,
    };
  });
}

export function buildScenarioCards(
  input: SipSimulationInput,
  annualReturnRate: number,
): ScenarioCardData[] {
  return formatScenarioCards(input.monthlySip, compareScenariosForRate(input, annualReturnRate));
}

export const SCENARIOS: readonly ScenarioCardData[] = buildScenarioCards(
  SAMPLE_INVESTOR_INPUT,
  DEFAULT_ANNUAL_RATE,
);

export type TrajectoryPoint = {
  label: string;
  month: number;
  continueCorpus: number;
  selectedCorpus: number;
  invested: number;
  goalTarget: number;
};

function buildTrajectoryCheckpoints(
  durationMonths: number,
): Array<{ month: number; label: string }> {
  const safeDuration = Math.max(0, Math.floor(durationMonths));
  if (safeDuration === 0) {
    return [{ month: 0, label: "Mo 0" }];
  }

  if (safeDuration < 12) {
    return Array.from({ length: safeDuration + 1 }, (_, month) => ({
      month,
      label: `Mo ${month}`,
    }));
  }

  const checkpoints: Array<{ month: number; label: string }> = [];
  for (let month = 0; month <= safeDuration; month += 12) {
    checkpoints.push({ month, label: `Yr ${month / 12}` });
  }

  if (safeDuration % 12 !== 0) {
    checkpoints.push({ month: safeDuration, label: `${safeDuration} mo` });
  }

  return checkpoints;
}

/**
 * Generates trajectory checkpoints using `sip-engine.ts` without duplicating math,
 * always terminating at the exact requested `durationMonths`.
 */
export function buildWealthTrajectory(
  input: SipSimulationInput,
  annualReturnRate: number,
  selectedDecision: SipScenarioId,
): TrajectoryPoint[] {
  const checkpoints = buildTrajectoryCheckpoints(input.durationMonths);

  return checkpoints.map(({ month, label }) => {
    const snapshot = compareScenariosForRate({ ...input, durationMonths: month }, annualReturnRate);
    const baseline = snapshot.continue;
    const chosen = snapshot[selectedDecision];

    return {
      label,
      month,
      continueCorpus: Math.round(baseline.projectedCorpus),
      selectedCorpus: Math.round(chosen.projectedCorpus),
      invested: Math.round(input.currentValue + chosen.totalContributions),
      goalTarget: Math.round(input.targetCorpus),
    };
  });
}

export function formatCompactInr(value: number): string {
  if (value >= 10_000_000) return `₹${(value / 10_000_000).toFixed(1).replace(/\.0$/, "")}Cr`;
  if (value >= 100_000) return `₹${(value / 100_000).toFixed(1).replace(/\.0$/, "")}L`;
  if (value >= 1_000) return `₹${(value / 1_000).toFixed(0)}K`;
  return `₹${Math.round(value)}`;
}

export const DARK_TOOLTIP_STYLE = {
  contentStyle: {
    backgroundColor: "rgba(12, 12, 18, 0.96)",
    border: "1px solid rgba(255, 255, 255, 0.16)",
    borderRadius: "12px",
    color: "#ffffff",
    fontSize: "12px",
    boxShadow: "0 10px 30px rgba(0, 0, 0, 0.55)",
  },
  labelStyle: {
    color: "#e4e4e7",
    fontWeight: 600,
    marginBottom: "4px",
  },
  itemStyle: {
    color: "#ffffff",
    fontWeight: 500,
  },
} as const;

export const DARK_BAR_TOOLTIP_CURSOR = {
  fill: "rgba(255, 255, 255, 0.06)",
} as const;

export const DARK_AREA_TOOLTIP_CURSOR = {
  stroke: "rgba(255, 255, 255, 0.25)",
  strokeWidth: 1,
} as const;

export const MAX_CUSTOM_AI_QUESTION_LENGTH = 120;
const MAX_AI_PROMPT_LENGTH = 500;
const MAX_PERSONAL_AI_PROMPT_LENGTH = 900;
const DEFAULT_AI_INSTRUCTION =
  "Explain what this SIP choice means for the goal in 2-3 simple sentences using only these figures.";
const DEFAULT_UNLINKED_AI_INSTRUCTION =
  "Explain what this SIP choice means in 2-3 simple sentences using only these figures without inventing a goal or target.";
const CUSTOM_QUESTION_PREFIX = 'Answer "';
const CUSTOM_QUESTION_SUFFIX = '" in 2-3 simple sentences using only these figures.';

function sanitizePromptText(value: string | undefined, maxLength: number): string {
  if (!value) return "";
  return value
    .replace(/[\r\n"“”]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
}

function normalizeCustomQuestion(customQuestion: string | undefined): string {
  return sanitizePromptText(customQuestion, MAX_CUSTOM_AI_QUESTION_LENGTH);
}

function formatPromptDuration(durationMonths: number): string {
  if (durationMonths < 12) {
    return `${durationMonths} month${durationMonths === 1 ? "" : "s"}`;
  }
  const years = durationMonths / 12;
  if (Number.isInteger(years)) {
    return `${years}yr (${durationMonths}mo)`;
  }
  return `${durationMonths}mo`;
}

/**
 * Builds a compact, PII-free prompt grounded strictly in `sip-engine.ts` outputs
 * and capped within the server function's 500-character limit.
 */
export function buildGoalExplanationPrompt(params: {
  goalName: string;
  category: string;
  selectedDecision: SipScenarioId;
  monthlySip: number;
  durationMonths: number;
  result: SipScenarioResult;
  customQuestion?: string | undefined;
}): string {
  const {
    goalName,
    category,
    selectedDecision,
    monthlySip,
    durationMonths,
    result,
    customQuestion,
  } = params;
  const years = Math.round(durationMonths / 12);
  const ratePct = Math.round(result.annualReturnRate * 100);
  const diffText =
    result.differenceVsContinue === 0
      ? "Baseline"
      : `-${inr(Math.abs(result.differenceVsContinue))}`;
  const goalText =
    result.goalStatus === "surplus"
      ? `+${inr(result.goalSurplus)} surplus`
      : result.goalStatus === "shortfall"
        ? `-${inr(result.goalShortfall)} shortfall`
        : "On target";

  const base = [
    `Goal: ${goalName} (${inr(result.goalTarget)}), ${category}.`,
    `Choice: ${SCENARIO_META[selectedDecision].shortTitle} (base SIP ${inr(monthlySip)}/mo).`,
    `Illustrative ${years}yr @${ratePct}%: Corpus ${inr(result.projectedCorpus)}, Contrib ${inr(result.totalContributions)}, Diff vs Continue ${diffText}, Goal ${goalText}.`,
  ].join(" ");

  const cleanedQuestion = normalizeCustomQuestion(customQuestion);
  if (cleanedQuestion) {
    const wrapperLength =
      base.length + 1 + CUSTOM_QUESTION_PREFIX.length + CUSTOM_QUESTION_SUFFIX.length;
    const availableQuestionLength = Math.max(0, MAX_AI_PROMPT_LENGTH - wrapperLength);
    const boundedQuestion = cleanedQuestion
      .slice(0, Math.min(MAX_CUSTOM_AI_QUESTION_LENGTH, availableQuestionLength))
      .trim();

    if (boundedQuestion) {
      return `${base} ${CUSTOM_QUESTION_PREFIX}${boundedQuestion}${CUSTOM_QUESTION_SUFFIX}`;
    }
  }

  const combined = `${base} ${DEFAULT_AI_INSTRUCTION}`;
  return combined.length <= MAX_AI_PROMPT_LENGTH
    ? combined
    : combined.slice(0, MAX_AI_PROMPT_LENGTH);
}

/**
 * Builds a compact, PII-free prompt for an authenticated user's personal investment
 * (linked to a combined/single goal or unlinked with an illustrative 96-month horizon).
 */
export function buildPersonalGoalExplanationPrompt(params: {
  fundName: string;
  category: string;
  currentValue: number;
  investedAmount: number;
  monthlySip: number;
  selectedDecision: SipScenarioId;
  durationMonths: number;
  result: SipScenarioResult;
  linkedGoal: {
    name: string;
    targetCorpus: number;
    linkedInvestmentCount: number;
    combinedCurrentValue: number;
    combinedMonthlySip: number;
    siblingMonthlySip: number;
  } | null;
  customQuestion?: string | undefined;
}): string {
  const {
    fundName,
    category,
    currentValue,
    investedAmount,
    monthlySip,
    selectedDecision,
    durationMonths,
    result,
    linkedGoal,
    customQuestion,
  } = params;

  const safeFundName = sanitizePromptText(fundName, 80) || "Personal SIP";
  const safeCategory = sanitizePromptText(category, 40) || "Personal Investment";
  const ratePct = Math.round(result.annualReturnRate * 100);
  const diffText =
    result.differenceVsContinue === 0
      ? "Baseline"
      : `-${inr(Math.abs(result.differenceVsContinue))}`;

  let base: string;
  if (linkedGoal) {
    const safeGoalName = sanitizePromptText(linkedGoal.name, 70) || "Financial Goal";
    const horizon = formatPromptDuration(durationMonths);
    const goalText =
      result.goalStatus === "surplus"
        ? `+${inr(result.goalSurplus)} surplus`
        : result.goalStatus === "shortfall"
          ? `-${inr(result.goalShortfall)} shortfall`
          : "On target";

    const investmentSummary =
      linkedGoal.linkedInvestmentCount > 1
        ? `Selected: ${safeFundName} (${safeCategory}, Value ${inr(currentValue)}, Invested ${inr(investedAmount)}, SIP ${inr(monthlySip)}/mo). Combined goal (${linkedGoal.linkedInvestmentCount} SIPs): Value ${inr(linkedGoal.combinedCurrentValue)}, continuing siblings ${inr(linkedGoal.siblingMonthlySip)}/mo (total ${inr(linkedGoal.combinedMonthlySip)}/mo).`
        : `Investment: ${safeFundName} (${safeCategory}, Value ${inr(currentValue)}, Invested ${inr(investedAmount)}, SIP ${inr(monthlySip)}/mo).`;

    base = [
      `Goal: ${safeGoalName} (Target ${inr(linkedGoal.targetCorpus)}, ${horizon}).`,
      investmentSummary,
      `Choice: ${SCENARIO_META[selectedDecision].shortTitle}. Illustrative @${ratePct}%: Corpus ${inr(result.projectedCorpus)}, Contrib ${inr(result.totalContributions)}, Diff vs Continue ${diffText}, Goal ${goalText}.`,
    ].join(" ");
  } else {
    base = [
      `Investment: ${safeFundName} (${safeCategory}, Value ${inr(currentValue)}, Invested ${inr(investedAmount)}, SIP ${inr(monthlySip)}/mo). No financial goal or target corpus is linked.`,
      `Choice: ${SCENARIO_META[selectedDecision].shortTitle}. Illustrative ${durationMonths}-month assumption only (not an actual user goal duration) @${ratePct}%: Corpus ${inr(result.projectedCorpus)}, Contrib ${inr(result.totalContributions)}, Diff vs Continue ${diffText}.`,
    ].join(" ");
  }

  const cleanedQuestion = normalizeCustomQuestion(customQuestion);
  if (cleanedQuestion) {
    const wrapperLength =
      base.length + 1 + CUSTOM_QUESTION_PREFIX.length + CUSTOM_QUESTION_SUFFIX.length;
    const availableQuestionLength = Math.max(0, MAX_PERSONAL_AI_PROMPT_LENGTH - wrapperLength);
    const boundedQuestion = cleanedQuestion
      .slice(0, Math.min(MAX_CUSTOM_AI_QUESTION_LENGTH, availableQuestionLength))
      .trim();

    if (boundedQuestion) {
      return `${base} ${CUSTOM_QUESTION_PREFIX}${boundedQuestion}${CUSTOM_QUESTION_SUFFIX}`;
    }
  }

  const defaultInstruction = linkedGoal ? DEFAULT_AI_INSTRUCTION : DEFAULT_UNLINKED_AI_INSTRUCTION;
  const combined = `${base} ${defaultInstruction}`;
  return combined.length <= MAX_PERSONAL_AI_PROMPT_LENGTH
    ? combined
    : combined.slice(0, MAX_PERSONAL_AI_PROMPT_LENGTH);
}
