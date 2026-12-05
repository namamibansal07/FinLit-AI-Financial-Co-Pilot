import { ArrowLeft, ArrowRight, Clock3, Target } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Tooltip, XAxis, YAxis } from "recharts";
import { ClientChart } from "@/components/ClientChart";
import { type Fund, inr } from "@/lib/funds";
import {
  type PortfolioItem,
  formatDurationLabel,
  normalizePortfolioItem,
} from "@/lib/portfolio.types";
import {
  DARK_BAR_TOOLTIP_CURSOR,
  DARK_TOOLTIP_STYLE,
  ILLUSTRATIVE_DURATION_MONTHS,
  formatCompactInr,
  formatScenarioCards,
} from "@/lib/sip-charts";
import { DEFAULT_RETURN_RATES, type SipScenarioId, type SipScenarioResult } from "@/lib/sip-engine";

const ILLUSTRATIVE_DURATION_YEARS = ILLUSTRATIVE_DURATION_MONTHS / 12;

function formatGoalStatus(
  result: SipScenarioResult,
  hasLinkedGoal: boolean,
): { text: string; className: string } {
  if (!hasLinkedGoal) {
    return { text: "No target set", className: "text-zinc-400" };
  }
  if (result.goalStatus === "surplus") {
    return { text: `+${inr(result.goalSurplus)} surplus`, className: "text-emerald-400" };
  }
  if (result.goalStatus === "shortfall") {
    return { text: `−${inr(result.goalShortfall)} shortfall`, className: "text-rose-400" };
  }
  return { text: "On target", className: "text-emerald-400" };
}

export type CoPilotProps = {
  fund: PortfolioItem | Fund;
  durationMonths?: number | undefined;
  selectedDecision: SipScenarioId | null;
  selectedRate: number;
  scenarioResults: Record<SipScenarioId, SipScenarioResult>;
  allRateResults: readonly SipScenarioResult[];
  onSelectRate: (rate: number) => void;
  onSelectDecision: (decision: SipScenarioId, stepAmount: number) => void;
  onBack: () => void;
  onNext?: (() => void) | undefined;
};

export function CoPilot({
  fund,
  durationMonths,
  selectedDecision,
  selectedRate,
  scenarioResults,
  allRateResults,
  onSelectRate,
  onSelectDecision,
  onBack,
  onNext,
}: CoPilotProps) {
  const item = normalizePortfolioItem(fund);
  const effectiveDurationMonths = durationMonths ?? item.goal.durationMonths;
  const effectiveYears = Number((effectiveDurationMonths / 12).toFixed(1));
  const currentValue = item.currentValue;
  const monthlySip = item.monthlySip;
  const hasLinkedGoal = item.goal.isLinked && item.goal.target > 0;
  const targetCorpus = hasLinkedGoal ? item.goal.target : 0;
  const progress = hasLinkedGoal ? Math.min(100, (currentValue / targetCorpus) * 100) : 0;

  const scenarioCards = formatScenarioCards(monthlySip, scenarioResults);
  const rateSummaries = DEFAULT_RETURN_RATES.map((rate) => {
    const rateResults = allRateResults.filter((item) => item.annualReturnRate === rate);
    const continueResult = rateResults.find((item) => item.scenario === "continue")!;
    const pauseResult = rateResults.find((item) => item.scenario === "pause")!;
    return { rate, continueResult, pauseResult };
  });

  const comparisonChartData = scenarioCards.map((card) => ({
    name: card.shortTitle,
    contributions: Math.round(card.total),
    corpus: Math.round(card.result.projectedCorpus),
    id: card.id,
  }));

  return (
    <div className="finlit-enter space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="pill-glass inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium"
        >
          <ArrowLeft size={14} /> Back to Dashboard
        </button>
        {selectedDecision !== null && onNext && (
          <button
            type="button"
            onClick={onNext}
            className="pill-primary inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
          >
            Review Goal Impact <ArrowRight size={14} />
          </button>
        )}
      </div>

      <section aria-labelledby="copilot-title" className="glass-panel rounded-2xl p-4 sm:p-6">
        <header className="border-b border-white/10 pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                Decision Centre · {item.category}
              </p>
              <h1
                id="copilot-title"
                className="mt-1 text-xl font-semibold leading-tight text-white sm:text-3xl"
              >
                Before you change your SIP, let&apos;s understand the impact.
              </h1>
            </div>
            <span
              className="max-w-full truncate rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-zinc-300"
              title={item.name}
            >
              {item.name}
            </span>
          </div>
          <p className="mt-2 text-xs font-light text-zinc-300 sm:text-sm">
            Compare how a temporary adjustment affects your final corpus, then choose a path to
            inspect its full goal trajectory.
          </p>
        </header>

        {/* Goal Summary Banner */}
        <section
          aria-labelledby="profile-title"
          className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              id="profile-title"
              className="flex items-center gap-2 text-sm font-semibold text-white"
            >
              <Target size={17} className="text-violet-400" /> {item.goal.name}
            </h2>
            <span className="flex items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-0.5 text-[11px] text-amber-200">
              <Clock3 size={13} />{" "}
              {item.source === "personal" && item.goal.isLinked
                ? `Goal horizon: ${formatDurationLabel(effectiveDurationMonths)}`
                : item.source === "personal"
                  ? `Default ${effectiveYears}-year horizon (${effectiveDurationMonths} months assumed · no goal linked)`
                  : `Illustrative ${ILLUSTRATIVE_DURATION_YEARS}-year horizon (${ILLUSTRATIVE_DURATION_MONTHS} months assumed · not user-verified)`}
            </span>
          </div>
          <div className="mt-3 flex items-end justify-between gap-3">
            <div>
              <p className="text-xs text-zinc-400">Current investment value</p>
              <p className="text-lg font-bold text-white">{inr(currentValue)}</p>
            </div>
            <p className="text-right text-xs text-zinc-300">
              {hasLinkedGoal ? `Goal target ${inr(targetCorpus)}` : "No financial goal linked"}
            </p>
          </div>
          <div
            role="progressbar"
            aria-label={`${item.goal.name} goal progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-400 transition-[width]"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-zinc-400">
            <span>
              Monthly SIP <b className="text-white">{inr(monthlySip)}</b>
            </span>
            <span>
              Selected return assumption:{" "}
              <b className="text-violet-300">{Math.round(selectedRate * 100)}% / year</b>
            </span>
          </div>
        </section>

        {/* Infographic Bar Chart */}
        <section className="mt-5 rounded-xl border border-white/10 bg-white/[0.02] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Contributions vs. Projected Corpus
              </h2>
              <p className="text-xs text-zinc-400">
                Visual comparison at {Math.round(selectedRate * 100)}% annual return over{" "}
                {effectiveDurationMonths === ILLUSTRATIVE_DURATION_MONTHS
                  ? `${ILLUSTRATIVE_DURATION_YEARS} years`
                  : formatDurationLabel(effectiveDurationMonths)}
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-zinc-300">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-zinc-500" /> Total Contributions
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-violet-400" /> Projected Corpus
              </span>
            </div>
          </div>
          <div className="mt-3 h-52 w-full">
            <ClientChart height={208} fallbackWidth={640}>
              <BarChart
                data={comparisonChartData}
                margin={{ top: 10, right: 12, left: -6, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(255,255,255,0.08)"
                  vertical={false}
                />
                <XAxis
                  dataKey="name"
                  interval={0}
                  tickFormatter={(v) => String(v).replace(" (1 mo)", "").replace(" (3 mo)", "")}
                  tick={{ fill: "#d4d4d8", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactInr}
                  tick={{ fill: "#a1a1aa", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(val, name) => [
                    inr(Number(val)),
                    name === "contributions" ? "Total Contributions" : "Projected Corpus",
                  ]}
                  cursor={DARK_BAR_TOOLTIP_CURSOR}
                  {...DARK_TOOLTIP_STYLE}
                />
                <Bar dataKey="contributions" fill="#71717a" radius={[6, 6, 0, 0]} />
                <Bar dataKey="corpus" radius={[6, 6, 0, 0]}>
                  {comparisonChartData.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={
                        entry.id === "continue"
                          ? "#34d399"
                          : entry.id === selectedDecision
                            ? "#c4b5fd"
                            : "#8b5cf6"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ClientChart>
          </div>
        </section>

        {/* 4 Option Cards */}
        <section aria-labelledby="scenarios-title" className="mt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="scenarios-title" className="text-sm font-semibold text-white">
              Compare your SIP options
            </h2>
            <span className="text-xs text-zinc-400">
              At {Math.round(selectedRate * 100)}% assumed return · {effectiveDurationMonths}-month
              horizon
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {scenarioCards.map((scenario) => {
              const Icon = scenario.icon;
              const goalDisplay = formatGoalStatus(scenario.result, hasLinkedGoal);
              const isSelected = scenario.id === selectedDecision;
              return (
                <article
                  key={scenario.id}
                  className={`rounded-xl border p-4 transition ${
                    isSelected
                      ? "border-violet-400 bg-violet-500/10 ring-1 ring-violet-400"
                      : "border-white/10 bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-medium text-zinc-400">{scenario.label}</p>
                      <h3 className="text-sm font-semibold text-white">{scenario.title}</h3>
                    </div>
                    <Icon size={16} className="mt-1 text-violet-300" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-xs text-zinc-400">Monthly contribution</p>
                  <p className="text-sm font-semibold text-white">{scenario.cadence}</p>
                  {scenario.cadenceNote && (
                    <p className="text-xs text-zinc-400">{scenario.cadenceNote}</p>
                  )}
                  <dl className="mt-3 space-y-2 border-t border-white/10 pt-3 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-400">Total contributions</dt>
                      <dd className="whitespace-nowrap text-right font-semibold text-white">
                        {inr(scenario.total)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-400">Projected corpus</dt>
                      <dd className="whitespace-nowrap text-right font-semibold text-white">
                        {inr(scenario.result.projectedCorpus)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-400">Difference vs continue</dt>
                      <dd className="whitespace-nowrap text-right font-semibold text-amber-300">
                        {scenario.difference === 0
                          ? "Baseline"
                          : `−${inr(Math.abs(scenario.difference))}`}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-zinc-400">Goal status</dt>
                      <dd
                        className={`whitespace-nowrap text-right font-semibold ${goalDisplay.className}`}
                      >
                        {goalDisplay.text}
                      </dd>
                    </div>
                  </dl>
                </article>
              );
            })}
          </div>
          <p className="mt-2.5 text-[11px] text-zinc-400">
            Projections assume end-of-month contributions over{" "}
            {item.source === "personal" && item.goal.isLinked
              ? `your ${effectiveDurationMonths}-month goal horizon`
              : `an illustrative ${effectiveDurationMonths}-month horizon`}
            . Temporary adjustments apply only to the initial month(s) and preserve your{" "}
            {inr(monthlySip)}/month SIP afterward.
          </p>
        </section>

        {/* Return Assumption Toggle Pills */}
        <section aria-labelledby="returns-title" className="mt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 id="returns-title" className="text-sm font-semibold text-white">
              Illustrative annual return assumptions
            </h2>
            <span className="text-[11px] text-zinc-400">
              Select a rate to update charts &amp; projections · Hypothetical only
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {rateSummaries.map(({ rate, continueResult, pauseResult }) => {
              const isSelected = rate === selectedRate;
              const goalDisplay = formatGoalStatus(continueResult, hasLinkedGoal);
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onSelectRate(rate)}
                  aria-pressed={isSelected}
                  className={`rounded-xl border px-3 py-3 text-center transition ${
                    isSelected
                      ? "border-violet-400 bg-violet-500/12 ring-1 ring-violet-400"
                      : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
                  }`}
                >
                  <p className="text-base font-bold text-white">{Math.round(rate * 100)}%</p>
                  <p className="text-[11px] text-zinc-400">Annual assumption</p>
                  <p className="mt-1.5 text-xs font-semibold text-white">
                    Continue: {inr(continueResult.projectedCorpus)}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    3-mo pause: {inr(pauseResult.projectedCorpus)}
                  </p>
                  <p className={`mt-1 text-[11px] font-medium ${goalDisplay.className}`}>
                    {goalDisplay.text}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Decision Buttons */}
        <section aria-labelledby="decision-title" className="mt-6 border-t border-white/10 pt-5">
          <div className="flex items-center gap-2">
            <h2 id="decision-title" className="text-sm font-semibold text-white">
              Choose an option to inspect its Goal Impact
            </h2>
            <ArrowRight size={15} className="text-zinc-400" aria-hidden="true" />
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {scenarioCards.map((scenario) => {
              const Icon = scenario.icon;
              const isSelected = scenario.id === selectedDecision;
              const stepAmount = scenario.id === "reduce" ? monthlySip / 2 : monthlySip;
              return (
                <button
                  key={scenario.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectDecision(scenario.id, stepAmount)}
                  className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-center text-xs font-semibold transition ${
                    isSelected || scenario.id === "continue"
                      ? isSelected
                        ? "pill-primary ring-2 ring-violet-400"
                        : "pill-primary"
                      : "pill-glass"
                  }`}
                >
                  <Icon size={15} /> {scenario.buttonLabel}
                </button>
              );
            })}
          </div>
        </section>
      </section>
    </div>
  );
}
