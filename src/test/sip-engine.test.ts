import { describe, expect, it } from "vitest";

import {
  DEFAULT_RETURN_RATES,
  SAMPLE_INVESTOR_INPUT,
  compareAllScenarios,
  compareScenariosForRate,
  getContributionForMonth,
  simulateSipScenario,
  toEffectiveMonthlyRate,
  type SipSimulationInput,
} from "@/lib/sip-engine";

function closedFormContinueCorpus(
  currentValue: number,
  monthlySip: number,
  months: number,
  annualRate: number,
): number {
  const r = toEffectiveMonthlyRate(annualRate);
  if (r === 0) return currentValue + monthlySip * months;
  const fvExisting = currentValue * Math.pow(1 + r, months);
  const fvSip = monthlySip * ((Math.pow(1 + r, months) - 1) / r);
  return fvExisting + fvSip;
}

describe("toEffectiveMonthlyRate", () => {
  it("converts effective annual rates using (1 + annualRate)^(1/12) - 1", () => {
    expect(toEffectiveMonthlyRate(0)).toBe(0);
    expect(toEffectiveMonthlyRate(0.06)).toBeCloseTo(Math.pow(1.06, 1 / 12) - 1, 12);
    expect(toEffectiveMonthlyRate(0.1)).toBeCloseTo(Math.pow(1.1, 1 / 12) - 1, 12);
    expect(toEffectiveMonthlyRate(0.12)).toBeCloseTo(Math.pow(1.12, 1 / 12) - 1, 12);
  });
});

describe("scenario contribution schedules", () => {
  it("reduces only month 1 and restores the original SIP for month 2 onward", () => {
    expect(getContributionForMonth("reduce", 1, 5_000)).toBe(2_500);
    expect(getContributionForMonth("reduce", 2, 5_000)).toBe(5_000);
    expect(getContributionForMonth("reduce", 96, 5_000)).toBe(5_000);
  });

  it("skips only month 1 and restores the original SIP from month 2 onward", () => {
    expect(getContributionForMonth("skip", 1, 5_000)).toBe(0);
    expect(getContributionForMonth("skip", 2, 5_000)).toBe(5_000);
    expect(getContributionForMonth("skip", 96, 5_000)).toBe(5_000);
  });

  it("pauses months 1 to 3 and resumes the original SIP from month 4 onward", () => {
    expect(getContributionForMonth("pause", 1, 5_000)).toBe(0);
    expect(getContributionForMonth("pause", 2, 5_000)).toBe(0);
    expect(getContributionForMonth("pause", 3, 5_000)).toBe(0);
    expect(getContributionForMonth("pause", 4, 5_000)).toBe(5_000);
    expect(getContributionForMonth("pause", 96, 5_000)).toBe(5_000);
  });
});

describe("SIP calculation engine across all scenarios and return assumptions", () => {
  it("evaluates all 4 scenarios across 6%, 10%, and 12% return assumptions", () => {
    const results = compareAllScenarios(SAMPLE_INVESTOR_INPUT, DEFAULT_RETURN_RATES);
    expect(results).toHaveLength(12);

    for (const rate of DEFAULT_RETURN_RATES) {
      const group = compareScenariosForRate(SAMPLE_INVESTOR_INPUT, rate);
      const r = toEffectiveMonthlyRate(rate);

      expect(group.continue.totalContributions).toBe(480_000);
      expect(group.reduce.totalContributions).toBe(477_500);
      expect(group.skip.totalContributions).toBe(475_000);
      expect(group.pause.totalContributions).toBe(465_000);

      // Verify exact compounding vs closed-form formula for Continue
      const expectedContinue = closedFormContinueCorpus(
        SAMPLE_INVESTOR_INPUT.currentValue,
        SAMPLE_INVESTOR_INPUT.monthlySip,
        SAMPLE_INVESTOR_INPUT.durationMonths,
        rate,
      );
      expect(group.continue.projectedCorpus).toBeCloseTo(expectedContinue, 6);
      expect(group.continue.differenceVsContinue).toBe(0);

      // Verify exact compounding loss of month-1 temporary reduction, month-1 skip, and 3-month pause
      expect(group.reduce.differenceVsContinue).toBeCloseTo(-2_500 * Math.pow(1 + r, 95), 6);
      expect(group.skip.differenceVsContinue).toBeCloseTo(-5_000 * Math.pow(1 + r, 95), 6);
      expect(group.pause.differenceVsContinue).toBeCloseTo(
        -5_000 * (Math.pow(1 + r, 95) + Math.pow(1 + r, 94) + Math.pow(1 + r, 93)),
        6,
      );

      // Ordering of projected corpus across scenarios
      expect(group.continue.projectedCorpus).toBeGreaterThan(group.reduce.projectedCorpus);
      expect(group.reduce.projectedCorpus).toBeGreaterThan(group.skip.projectedCorpus);
      expect(group.skip.projectedCorpus).toBeGreaterThan(group.pause.projectedCorpus);

      // Accounting identity: projectedCorpus = currentValue + totalContributions + estimatedGains
      for (const scenarioResult of Object.values(group)) {
        expect(scenarioResult.projectedCorpus).toBeCloseTo(
          SAMPLE_INVESTOR_INPUT.currentValue +
            scenarioResult.totalContributions +
            scenarioResult.estimatedGains,
          6,
        );
      }
    }
  });

  it("does not permanently mutate the input object or monthlySip during reduce", () => {
    const input: SipSimulationInput = { ...SAMPLE_INVESTOR_INPUT };
    const snapshot = { ...input };

    const result = simulateSipScenario(input, "reduce", 0.1);

    expect(input).toEqual(snapshot);
    expect(result.totalContributions).toBe(2_500 + 95 * 5_000);
  });

  it("computes goal shortfall at 6% and goal surplus at 10% and 12% against ₹10,00,000", () => {
    const at6 = compareScenariosForRate(SAMPLE_INVESTOR_INPUT, 0.06);
    expect(at6.continue.goalStatus).toBe("shortfall");
    expect(at6.continue.goalDelta).toBeLessThan(0);
    expect(at6.continue.goalShortfall).toBeCloseTo(1_000_000 - at6.continue.projectedCorpus, 6);
    expect(at6.continue.goalSurplus).toBe(0);

    for (const rate of [0.1, 0.12]) {
      const group = compareScenariosForRate(SAMPLE_INVESTOR_INPUT, rate);
      expect(group.continue.goalStatus).toBe("surplus");
      expect(group.continue.goalDelta).toBeGreaterThan(0);
      expect(group.continue.goalSurplus).toBeCloseTo(group.continue.projectedCorpus - 1_000_000, 6);
      expect(group.continue.goalShortfall).toBe(0);
    }
  });

  it("handles zero return (0%) without compounding gains", () => {
    const zeroReturn = compareScenariosForRate(SAMPLE_INVESTOR_INPUT, 0);

    expect(zeroReturn.continue.monthlyReturnRate).toBe(0);
    expect(zeroReturn.continue.projectedCorpus).toBe(660_000);
    expect(zeroReturn.continue.estimatedGains).toBe(0);
    expect(zeroReturn.continue.goalShortfall).toBe(340_000);

    expect(zeroReturn.reduce.projectedCorpus).toBe(657_500);
    expect(zeroReturn.reduce.differenceVsContinue).toBe(-2_500);

    expect(zeroReturn.skip.projectedCorpus).toBe(655_000);
    expect(zeroReturn.skip.differenceVsContinue).toBe(-5_000);

    expect(zeroReturn.pause.projectedCorpus).toBe(645_000);
    expect(zeroReturn.pause.differenceVsContinue).toBe(-15_000);
  });

  it("handles zero investment duration (0 months) cleanly", () => {
    const zeroDurationInput: SipSimulationInput = {
      ...SAMPLE_INVESTOR_INPUT,
      durationMonths: 0,
    };

    const results = compareScenariosForRate(zeroDurationInput, 0.12);

    for (const scenarioResult of Object.values(results)) {
      expect(scenarioResult.projectedCorpus).toBe(180_000);
      expect(scenarioResult.totalContributions).toBe(0);
      expect(scenarioResult.estimatedGains).toBe(0);
      expect(scenarioResult.differenceVsContinue).toBe(0);
      expect(scenarioResult.goalStatus).toBe("shortfall");
      expect(scenarioResult.goalShortfall).toBe(820_000);
    }
  });

  it("rejects invalid inputs with RangeError", () => {
    expect(() =>
      simulateSipScenario({ ...SAMPLE_INVESTOR_INPUT, durationMonths: -1 }, "continue", 0.1),
    ).toThrow(RangeError);
    expect(() =>
      simulateSipScenario({ ...SAMPLE_INVESTOR_INPUT, durationMonths: 12.5 }, "continue", 0.1),
    ).toThrow(RangeError);
    expect(() => simulateSipScenario(SAMPLE_INVESTOR_INPUT, "continue", -1.5)).toThrow(RangeError);
  });

  it("handles zero monthly SIP across all scenarios", () => {
    const zeroSipInput: SipSimulationInput = {
      ...SAMPLE_INVESTOR_INPUT,
      monthlySip: 0,
    };
    const results = compareScenariosForRate(zeroSipInput, 0.1);
    const expectedCorpus = closedFormContinueCorpus(180_000, 0, 96, 0.1);

    for (const scenarioResult of Object.values(results)) {
      expect(scenarioResult.totalContributions).toBe(0);
      expect(scenarioResult.projectedCorpus).toBeCloseTo(expectedCorpus, 6);
      expect(scenarioResult.estimatedGains).toBeCloseTo(expectedCorpus - 180_000, 6);
      expect(scenarioResult.differenceVsContinue).toBe(0);
    }

    const emptyAll = simulateSipScenario(
      { currentValue: 0, monthlySip: 0, durationMonths: 12, targetCorpus: 100_000 },
      "continue",
      0.1,
    );
    expect(emptyAll.projectedCorpus).toBe(0);
    expect(emptyAll.totalContributions).toBe(0);
    expect(emptyAll.estimatedGains).toBe(0);
  });

  it("handles zero starting corpus (pure SIP accumulation)", () => {
    const pureSipInput: SipSimulationInput = {
      ...SAMPLE_INVESTOR_INPUT,
      currentValue: 0,
    };
    const results = compareScenariosForRate(pureSipInput, 0.12);
    const expectedContinue = closedFormContinueCorpus(0, 5_000, 96, 0.12);

    expect(results.continue.projectedCorpus).toBeCloseTo(expectedContinue, 6);
    expect(results.continue.totalContributions).toBe(480_000);
    expect(results.reduce.totalContributions).toBe(477_500);
    expect(results.skip.totalContributions).toBe(475_000);
    expect(results.pause.totalContributions).toBe(465_000);
    expect(results.continue.estimatedGains).toBeCloseTo(expectedContinue - 480_000, 6);
  });

  it("handles a one-month duration and confirms end-of-month contribution timing", () => {
    const pureOneMonth = simulateSipScenario(
      { currentValue: 0, monthlySip: 5_000, durationMonths: 1, targetCorpus: 10_000 },
      "continue",
      0.12,
    );
    expect(pureOneMonth.projectedCorpus).toBe(5_000);
    expect(pureOneMonth.totalContributions).toBe(5_000);
    expect(pureOneMonth.estimatedGains).toBe(0);

    const oneMonthWithCorpus = compareScenariosForRate(
      { ...SAMPLE_INVESTOR_INPUT, durationMonths: 1 },
      0.12,
    );
    const r = toEffectiveMonthlyRate(0.12);
    const grownCorpus = 180_000 * (1 + r);

    expect(oneMonthWithCorpus.continue.projectedCorpus).toBeCloseTo(grownCorpus + 5_000, 6);
    expect(oneMonthWithCorpus.reduce.projectedCorpus).toBeCloseTo(grownCorpus + 2_500, 6);
    expect(oneMonthWithCorpus.skip.projectedCorpus).toBeCloseTo(grownCorpus, 6);
    expect(oneMonthWithCorpus.pause.projectedCorpus).toBeCloseTo(grownCorpus, 6);
  });

  it("handles pause with durations shorter than or equal to three months", () => {
    for (const durationMonths of [1, 2, 3]) {
      const group = compareScenariosForRate({ ...SAMPLE_INVESTOR_INPUT, durationMonths }, 0.1);
      const r = toEffectiveMonthlyRate(0.1);
      const expectedPauseCorpus = 180_000 * Math.pow(1 + r, durationMonths);

      expect(group.pause.totalContributions).toBe(0);
      expect(group.pause.projectedCorpus).toBeCloseTo(expectedPauseCorpus, 6);
      expect(group.pause.differenceVsContinue).toBeCloseTo(
        expectedPauseCorpus - group.continue.projectedCorpus,
        6,
      );
    }
  });

  it("supports custom reducedFirstMonthSip values and enforces upper bound", () => {
    const r = toEffectiveMonthlyRate(0.1);
    const customReduce = simulateSipScenario(
      { ...SAMPLE_INVESTOR_INPUT, reducedFirstMonthSip: 1_000 },
      "reduce",
      0.1,
    );
    expect(customReduce.totalContributions).toBe(1_000 + 95 * 5_000);
    expect(customReduce.differenceVsContinue).toBeCloseTo(-4_000 * Math.pow(1 + r, 95), 6);

    const zeroReduce = simulateSipScenario(
      { ...SAMPLE_INVESTOR_INPUT, reducedFirstMonthSip: 0 },
      "reduce",
      0.1,
    );
    const skipResult = simulateSipScenario(SAMPLE_INVESTOR_INPUT, "skip", 0.1);
    expect(zeroReduce.projectedCorpus).toBeCloseTo(skipResult.projectedCorpus, 10);
    expect(zeroReduce.totalContributions).toBe(475_000);

    const fullReduce = simulateSipScenario(
      { ...SAMPLE_INVESTOR_INPUT, reducedFirstMonthSip: 5_000 },
      "reduce",
      0.1,
    );
    expect(fullReduce.differenceVsContinue).toBe(0);

    expect(() =>
      simulateSipScenario({ ...SAMPLE_INVESTOR_INPUT, reducedFirstMonthSip: 6_000 }, "reduce", 0.1),
    ).toThrow(RangeError);
    expect(() =>
      simulateSipScenario(
        { ...SAMPLE_INVESTOR_INPUT, monthlySip: 0, reducedFirstMonthSip: 100 },
        "reduce",
        0.1,
      ),
    ).toThrow(RangeError);
  });

  it("classifies exact and epsilon-close goal matches as on-target", () => {
    const exactAtZero = simulateSipScenario(
      { ...SAMPLE_INVESTOR_INPUT, targetCorpus: 660_000 },
      "continue",
      0,
    );
    expect(exactAtZero.goalStatus).toBe("on-target");
    expect(exactAtZero.goalDelta).toBe(0);
    expect(exactAtZero.goalShortfall).toBe(0);
    expect(exactAtZero.goalSurplus).toBe(0);

    const closedFormTarget = closedFormContinueCorpus(180_000, 5_000, 96, 0.1);
    const compoundedMatch = simulateSipScenario(
      { ...SAMPLE_INVESTOR_INPUT, targetCorpus: closedFormTarget },
      "continue",
      0.1,
    );
    expect(compoundedMatch.goalStatus).toBe("on-target");
    expect(compoundedMatch.goalDelta).toBe(0);
    expect(compoundedMatch.goalShortfall).toBe(0);
    expect(compoundedMatch.goalSurplus).toBe(0);
  });

  it("handles valid negative annual return rates (> -1)", () => {
    const group = compareScenariosForRate(SAMPLE_INVESTOR_INPUT, -0.1);
    const expectedContinue = closedFormContinueCorpus(180_000, 5_000, 96, -0.1);

    expect(group.continue.monthlyReturnRate).toBeLessThan(0);
    expect(group.continue.projectedCorpus).toBeCloseTo(expectedContinue, 6);
    expect(group.continue.estimatedGains).toBeLessThan(0);
    // More principal still yields a larger final corpus, while withholding cash avoids losses (smaller negative gains).
    expect(group.continue.projectedCorpus).toBeGreaterThan(group.reduce.projectedCorpus);
    expect(group.reduce.projectedCorpus).toBeGreaterThan(group.skip.projectedCorpus);
    expect(group.skip.projectedCorpus).toBeGreaterThan(group.pause.projectedCorpus);
    expect(group.pause.estimatedGains).toBeGreaterThan(group.skip.estimatedGains);
    expect(group.skip.estimatedGains).toBeGreaterThan(group.reduce.estimatedGains);
    expect(group.reduce.estimatedGains).toBeGreaterThan(group.continue.estimatedGains);
    expect(Math.abs(group.pause.differenceVsContinue)).toBeLessThan(15_000);
  });

  it("runs simulateSipScenario directly for all four scenarios", () => {
    const expectedByScenario = compareScenariosForRate(SAMPLE_INVESTOR_INPUT, 0.1);
    for (const scenario of ["continue", "reduce", "skip", "pause"] as const) {
      const direct = simulateSipScenario(SAMPLE_INVESTOR_INPUT, scenario, 0.1);
      expect(direct).toEqual(expectedByScenario[scenario]);
    }
  });

  it("rejects NaN, Infinity, -Infinity, <= -1 returns, and invalid getContributionForMonth args", () => {
    for (const badValue of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1]) {
      expect(() =>
        simulateSipScenario({ ...SAMPLE_INVESTOR_INPUT, currentValue: badValue }, "continue", 0.1),
      ).toThrow(RangeError);
      expect(() =>
        simulateSipScenario({ ...SAMPLE_INVESTOR_INPUT, monthlySip: badValue }, "continue", 0.1),
      ).toThrow(RangeError);
      expect(() =>
        simulateSipScenario({ ...SAMPLE_INVESTOR_INPUT, targetCorpus: badValue }, "continue", 0.1),
      ).toThrow(RangeError);
      expect(() =>
        simulateSipScenario(
          { ...SAMPLE_INVESTOR_INPUT, reducedFirstMonthSip: badValue },
          "reduce",
          0.1,
        ),
      ).toThrow(RangeError);
      expect(() =>
        simulateSipScenario(
          { ...SAMPLE_INVESTOR_INPUT, durationMonths: badValue },
          "continue",
          0.1,
        ),
      ).toThrow(RangeError);
      expect(() => simulateSipScenario(SAMPLE_INVESTOR_INPUT, "continue", badValue)).toThrow(
        RangeError,
      );
    }

    for (const badMonth of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => getContributionForMonth("continue", badMonth, 5_000)).toThrow(RangeError);
    }
    for (const badSip of [-100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => getContributionForMonth("continue", 1, badSip)).toThrow(RangeError);
    }
    for (const badReduced of [-1, Number.NaN, Number.POSITIVE_INFINITY, 6_000]) {
      expect(() => getContributionForMonth("reduce", 1, 5_000, badReduced)).toThrow(RangeError);
    }
  });
});
