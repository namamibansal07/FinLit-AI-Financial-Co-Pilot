/**
 * Financial calculation engine for FinLit SIP decision-support simulations.
 *
 * Uses a deterministic month-by-month compounding model with end-of-month
 * contributions and effective monthly return conversion.
 */

export type SipScenarioId = "continue" | "reduce" | "skip" | "pause";

export type SipSimulationInput = {
  /** Existing invested value at the start of the remaining duration (in ₹). */
  readonly currentValue: number;
  /** Original recurring monthly SIP amount for the selected investment (in ₹). */
  readonly monthlySip: number;
  /**
   * Optional combined recurring monthly SIP of sibling investments sharing the same goal (in ₹).
   * Sibling investments continue their original SIP across all scenarios while temporary
   * Reduce/Skip/Pause changes apply only to `monthlySip`.
   */
  readonly siblingMonthlySip?: number | undefined;
  /** Number of remaining months in the investment horizon. */
  readonly durationMonths: number;
  /** Target corpus for the investor's financial goal (in ₹). */
  readonly targetCorpus: number;
  /**
   * Optional custom contribution for month 1 in the "reduce" scenario.
   * Defaults to 50% of `monthlySip` when omitted.
   */
  readonly reducedFirstMonthSip?: number | undefined;
};

export type GoalStatus = "surplus" | "shortfall" | "on-target";

export type SipScenarioResult = {
  scenario: SipScenarioId;
  /** Annual effective return assumption as a decimal (e.g. 0.10 for 10%). */
  annualReturnRate: number;
  /** Effective monthly return rate derived via (1 + annualReturnRate)^(1/12) - 1. */
  monthlyReturnRate: number;
  /** Final projected corpus at the end of `durationMonths` (in ₹). */
  projectedCorpus: number;
  /** Sum of monthly SIP contributions made during `durationMonths` (in ₹). */
  totalContributions: number;
  /** Investment gains earned during `durationMonths`: projectedCorpus - currentValue - totalContributions. */
  estimatedGains: number;
  /** Projected corpus minus the "continue" baseline at the same return rate (in ₹). */
  differenceVsContinue: number;
  /** Goal target used for comparison (in ₹). */
  goalTarget: number;
  /** Signed difference against `goalTarget`: positive = surplus, negative = shortfall. */
  goalDelta: number;
  /** Amount short of `goalTarget` (0 when goal is met or exceeded). */
  goalShortfall: number;
  /** Amount above `goalTarget` (0 when goal is not met). */
  goalSurplus: number;
  goalStatus: GoalStatus;
};

export const SAMPLE_INVESTOR_INPUT: SipSimulationInput = {
  currentValue: 180_000,
  monthlySip: 5_000,
  durationMonths: 96,
  targetCorpus: 1_000_000,
};

export const DEFAULT_RETURN_RATES = [0.06, 0.1, 0.12] as const;

export const SIP_SCENARIO_IDS: readonly SipScenarioId[] = ["continue", "reduce", "skip", "pause"];

const PAUSE_DURATION_MONTHS = 3;
const GOAL_EPSILON = 1e-6;

function assertNonNegativeFinite(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${fieldName} must be a finite non-negative number.`);
  }
}

/**
 * Converts an effective annual return rate (decimal, e.g. 0.12 for 12%)
 * into an effective monthly compounding rate.
 */
export function toEffectiveMonthlyRate(annualReturnRate: number): number {
  if (!Number.isFinite(annualReturnRate) || annualReturnRate <= -1) {
    throw new RangeError("annualReturnRate must be a finite number > -1.");
  }
  if (annualReturnRate === 0) return 0;
  return Math.pow(1 + annualReturnRate, 1 / 12) - 1;
}

/**
 * Returns the contribution for a given 1-based month under the chosen scenario.
 * Temporary changes (reduce, skip, pause) never mutate the original `monthlySip`.
 */
export function getContributionForMonth(
  scenario: SipScenarioId,
  month: number,
  monthlySip: number,
  reducedFirstMonthSip?: number,
): number {
  if (!Number.isInteger(month) || month < 1) {
    throw new RangeError("month must be a positive integer (1-based).");
  }
  assertNonNegativeFinite(monthlySip, "monthlySip");
  if (reducedFirstMonthSip !== undefined) {
    assertNonNegativeFinite(reducedFirstMonthSip, "reducedFirstMonthSip");
    if (reducedFirstMonthSip > monthlySip) {
      throw new RangeError("reducedFirstMonthSip must not exceed monthlySip.");
    }
  }

  switch (scenario) {
    case "continue":
      return monthlySip;
    case "reduce":
      return month === 1 ? (reducedFirstMonthSip ?? monthlySip / 2) : monthlySip;
    case "skip":
      return month === 1 ? 0 : monthlySip;
    case "pause":
      return month <= PAUSE_DURATION_MONTHS ? 0 : monthlySip;
  }
}

function validateInput(input: SipSimulationInput): void {
  assertNonNegativeFinite(input.currentValue, "currentValue");
  assertNonNegativeFinite(input.monthlySip, "monthlySip");
  if (input.siblingMonthlySip !== undefined) {
    assertNonNegativeFinite(input.siblingMonthlySip, "siblingMonthlySip");
  }
  if (!Number.isInteger(input.durationMonths) || input.durationMonths < 0) {
    throw new RangeError("durationMonths must be a non-negative integer.");
  }
  assertNonNegativeFinite(input.targetCorpus, "targetCorpus");
  if (input.reducedFirstMonthSip !== undefined) {
    assertNonNegativeFinite(input.reducedFirstMonthSip, "reducedFirstMonthSip");
    if (input.reducedFirstMonthSip > input.monthlySip) {
      throw new RangeError("reducedFirstMonthSip must not exceed monthlySip.");
    }
  }
}

type RawSimulationResult = {
  monthlyReturnRate: number;
  projectedCorpus: number;
  totalContributions: number;
  estimatedGains: number;
};

function runMonthlySimulation(
  input: SipSimulationInput,
  scenario: SipScenarioId,
  annualReturnRate: number,
): RawSimulationResult {
  const monthlyReturnRate = toEffectiveMonthlyRate(annualReturnRate);
  const siblingSip = input.siblingMonthlySip ?? 0;
  let corpus = input.currentValue;
  let totalContributions = 0;

  for (let month = 1; month <= input.durationMonths; month += 1) {
    // Grow existing corpus first, then add end-of-month SIP contribution (selected + continuing siblings).
    corpus *= 1 + monthlyReturnRate;
    const contribution =
      getContributionForMonth(scenario, month, input.monthlySip, input.reducedFirstMonthSip) +
      siblingSip;
    corpus += contribution;
    totalContributions += contribution;
  }

  const estimatedGains = corpus - input.currentValue - totalContributions;

  return {
    monthlyReturnRate,
    projectedCorpus: corpus,
    totalContributions,
    estimatedGains,
  };
}

function buildScenarioResult(
  input: SipSimulationInput,
  scenario: SipScenarioId,
  annualReturnRate: number,
  raw: RawSimulationResult,
  continueProjectedCorpus: number,
): SipScenarioResult {
  const differenceVsContinue =
    scenario === "continue" ? 0 : raw.projectedCorpus - continueProjectedCorpus;
  const rawGoalDelta = raw.projectedCorpus - input.targetCorpus;
  const isOnTarget = Math.abs(rawGoalDelta) <= GOAL_EPSILON;
  const goalDelta = isOnTarget ? 0 : rawGoalDelta;
  const goalShortfall = isOnTarget ? 0 : Math.max(0, -rawGoalDelta);
  const goalSurplus = isOnTarget ? 0 : Math.max(0, rawGoalDelta);
  const goalStatus: GoalStatus = isOnTarget
    ? "on-target"
    : rawGoalDelta > 0
      ? "surplus"
      : "shortfall";

  return {
    scenario,
    annualReturnRate,
    monthlyReturnRate: raw.monthlyReturnRate,
    projectedCorpus: raw.projectedCorpus,
    totalContributions: raw.totalContributions,
    estimatedGains: raw.estimatedGains,
    differenceVsContinue,
    goalTarget: input.targetCorpus,
    goalDelta,
    goalShortfall,
    goalSurplus,
    goalStatus,
  };
}

/**
 * Simulates a single SIP scenario for a given annual return assumption.
 */
export function simulateSipScenario(
  input: SipSimulationInput,
  scenario: SipScenarioId,
  annualReturnRate: number,
): SipScenarioResult {
  validateInput(input);
  const raw = runMonthlySimulation(input, scenario, annualReturnRate);
  const continueCorpus =
    scenario === "continue"
      ? raw.projectedCorpus
      : runMonthlySimulation(input, "continue", annualReturnRate).projectedCorpus;

  return buildScenarioResult(input, scenario, annualReturnRate, raw, continueCorpus);
}

/**
 * Compares all four SIP scenarios for a single annual return assumption.
 */
export function compareScenariosForRate(
  input: SipSimulationInput,
  annualReturnRate: number,
): Record<SipScenarioId, SipScenarioResult> {
  validateInput(input);

  const continueRaw = runMonthlySimulation(input, "continue", annualReturnRate);
  const reduceRaw = runMonthlySimulation(input, "reduce", annualReturnRate);
  const skipRaw = runMonthlySimulation(input, "skip", annualReturnRate);
  const pauseRaw = runMonthlySimulation(input, "pause", annualReturnRate);

  const baselineCorpus = continueRaw.projectedCorpus;

  return {
    continue: buildScenarioResult(input, "continue", annualReturnRate, continueRaw, baselineCorpus),
    reduce: buildScenarioResult(input, "reduce", annualReturnRate, reduceRaw, baselineCorpus),
    skip: buildScenarioResult(input, "skip", annualReturnRate, skipRaw, baselineCorpus),
    pause: buildScenarioResult(input, "pause", annualReturnRate, pauseRaw, baselineCorpus),
  };
}

/**
 * Runs all four SIP scenarios across all provided annual return assumptions.
 */
export function compareAllScenarios(
  input: SipSimulationInput = SAMPLE_INVESTOR_INPUT,
  annualReturnRates: readonly number[] = DEFAULT_RETURN_RATES,
): SipScenarioResult[] {
  validateInput(input);

  return annualReturnRates.flatMap((rate) => {
    const byScenario = compareScenariosForRate(input, rate);
    return SIP_SCENARIO_IDS.map((scenarioId) => byScenario[scenarioId]);
  });
}

export type CombinedGoalInvestmentInput = {
  readonly id: string;
  readonly currentValue: number;
  readonly monthlySip: number;
};

export type CombinedGoalSimulationParams = {
  readonly investments: readonly CombinedGoalInvestmentInput[];
  readonly selectedInvestmentId: string;
  readonly durationMonths: number;
  readonly targetCorpus: number;
  readonly reducedFirstMonthSip?: number | undefined;
};

export type CombinedGoalSimulationSetup = {
  readonly combinedCurrentValue: number;
  readonly combinedMonthlySip: number;
  readonly selectedMonthlySip: number;
  readonly siblingMonthlySip: number;
  readonly simulationInput: SipSimulationInput;
};

/**
 * Builds a deduplicated combined-goal simulation input where only the selected investment's
 * monthly SIP varies under Reduce/Skip/Pause while sibling investments continue their original SIPs.
 */
export function buildCombinedGoalSimulationInput(
  params: CombinedGoalSimulationParams,
): CombinedGoalSimulationSetup {
  const seenIds = new Set<string>();
  let combinedCurrentValue = 0;
  let combinedMonthlySip = 0;
  let selectedMonthlySip = 0;
  let siblingMonthlySip = 0;
  let foundSelected = false;

  for (const investment of params.investments) {
    if (seenIds.has(investment.id)) {
      throw new RangeError(`Duplicate investment id "${investment.id}" in combined goal input.`);
    }
    seenIds.add(investment.id);
    assertNonNegativeFinite(investment.currentValue, "currentValue");
    assertNonNegativeFinite(investment.monthlySip, "monthlySip");

    combinedCurrentValue += investment.currentValue;
    combinedMonthlySip += investment.monthlySip;

    if (investment.id === params.selectedInvestmentId) {
      foundSelected = true;
      selectedMonthlySip = investment.monthlySip;
    } else {
      siblingMonthlySip += investment.monthlySip;
    }
  }

  if (!foundSelected) {
    throw new RangeError(
      `Selected investment "${params.selectedInvestmentId}" is not linked to this goal.`,
    );
  }

  const simulationInput: SipSimulationInput = {
    currentValue: combinedCurrentValue,
    monthlySip: selectedMonthlySip,
    siblingMonthlySip,
    durationMonths: params.durationMonths,
    targetCorpus: params.targetCorpus,
    ...(params.reducedFirstMonthSip !== undefined
      ? { reducedFirstMonthSip: params.reducedFirstMonthSip }
      : {}),
  };
  validateInput(simulationInput);

  return {
    combinedCurrentValue,
    combinedMonthlySip,
    selectedMonthlySip,
    siblingMonthlySip,
    simulationInput,
  };
}

/**
 * Returns the total combined monthly contribution at 1-based `month` for a combined goal.
 */
export function getCombinedContributionForMonth(
  params: CombinedGoalSimulationParams,
  scenario: SipScenarioId,
  month: number,
): number {
  const setup = buildCombinedGoalSimulationInput(params);
  if (month > params.durationMonths) {
    return 0;
  }
  return (
    getContributionForMonth(
      scenario,
      month,
      setup.selectedMonthlySip,
      params.reducedFirstMonthSip,
    ) + setup.siblingMonthlySip
  );
}

/**
 * Simulates a single scenario for a combined financial goal at a given annual return assumption.
 */
export function simulateCombinedGoalScenario(
  params: CombinedGoalSimulationParams,
  scenario: SipScenarioId,
  annualReturnRate: number,
): CombinedGoalSimulationSetup & { result: SipScenarioResult } {
  const setup = buildCombinedGoalSimulationInput(params);
  return {
    ...setup,
    result: simulateSipScenario(setup.simulationInput, scenario, annualReturnRate),
  };
}

/**
 * Compares all four SIP scenarios for a combined financial goal at a given return rate.
 */
export function compareCombinedGoalScenariosForRate(
  params: CombinedGoalSimulationParams,
  annualReturnRate: number,
): CombinedGoalSimulationSetup & { results: Record<SipScenarioId, SipScenarioResult> } {
  const setup = buildCombinedGoalSimulationInput(params);
  return {
    ...setup,
    results: compareScenariosForRate(setup.simulationInput, annualReturnRate),
  };
}

/**
 * Runs all four scenarios across all return assumptions for a combined financial goal.
 */
export function compareAllCombinedGoalScenarios(
  params: CombinedGoalSimulationParams,
  annualReturnRates: readonly number[] = DEFAULT_RETURN_RATES,
): CombinedGoalSimulationSetup & { results: SipScenarioResult[] } {
  const setup = buildCombinedGoalSimulationInput(params);
  return {
    ...setup,
    results: compareAllScenarios(setup.simulationInput, annualReturnRates),
  };
}
