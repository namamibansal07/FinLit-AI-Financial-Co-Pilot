import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Clock3,
  Loader2,
  RotateCcw,
  Sparkles,
  Target,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ClientChart } from "@/components/ClientChart";
import { type Fund, inr } from "@/lib/funds";
import {
  type CombinedGoalContext,
  type PortfolioItem,
  normalizePortfolioItem,
} from "@/lib/portfolio.types";
import {
  DARK_AREA_TOOLTIP_CURSOR,
  DARK_BAR_TOOLTIP_CURSOR,
  DARK_TOOLTIP_STYLE,
  MAX_CUSTOM_AI_QUESTION_LENGTH,
  SCENARIO_META,
  type TrajectoryPoint,
  formatCompactInr,
} from "@/lib/sip-charts";
import {
  DEFAULT_RETURN_RATES,
  SIP_SCENARIO_IDS,
  type SipScenarioId,
  type SipScenarioResult,
} from "@/lib/sip-engine";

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

function GoalRing({ pct, isMet }: { pct: number; isMet: boolean }) {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = 38;
  const c = 2 * Math.PI * r;
  const dash = (clamped / 100) * c;

  return (
    <div className="relative grid h-24 w-24 shrink-0 place-items-center">
      <svg viewBox="0 0 100 100" className="h-24 w-24 -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="10" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={isMet ? "#34d399" : "#a78bfa"}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${c}`}
        />
      </svg>
      <div className="absolute text-center">
        <p className="text-base font-bold text-white">{Math.round(pct)}%</p>
        <p className="text-[11px] text-zinc-400">of goal</p>
      </div>
    </div>
  );
}

export type AiExplanationState = {
  status: "idle" | "loading" | "success" | "error";
  text: string | null;
  error: string | null;
  customQuestion: string;
};

export type PersonalAiQuotaDisplay = {
  remaining: number | null;
  retryAfterAt: string | null;
  isBlocked?: boolean | undefined;
};

export function GoalImpact({
  fund,
  goalContext = null,
  selectedDecision,
  selectedRate,
  durationMonths,
  scenarioResults,
  allRateResults,
  trajectory,
  aiState,
  aiDisabledReason,
  personalQuota = null,
  onCustomQuestionChange,
  onExplain,
  onSelectRate,
  onBack,
  onConfirm,
}: {
  fund: PortfolioItem | Fund;
  goalContext?: CombinedGoalContext | null | undefined;
  selectedDecision: SipScenarioId;
  selectedRate: number;
  durationMonths: number;
  scenarioResults: Record<SipScenarioId, SipScenarioResult>;
  allRateResults: readonly SipScenarioResult[];
  trajectory: readonly TrajectoryPoint[];
  aiState: AiExplanationState;
  aiDisabledReason?: string | null | undefined;
  personalQuota?: PersonalAiQuotaDisplay | null | undefined;
  onCustomQuestionChange: (question: string) => void;
  onExplain: () => void;
  onSelectRate: (rate: number) => void;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const item = normalizePortfolioItem(fund);
  const activeResult = scenarioResults[selectedDecision];
  const decisionMeta = SCENARIO_META[selectedDecision];
  const isCombinedGoal = Boolean(goalContext && goalContext.linkedInvestmentCount > 1);
  const currentValue = isCombinedGoal ? goalContext!.combinedCurrentValue : item.currentValue;
  const monthlySip = item.monthlySip;
  const siblingMonthlySip = isCombinedGoal ? goalContext!.siblingMonthlySip : 0;
  const durationYears = Number((durationMonths / 12).toFixed(1));
  const hasLinkedGoal = item.goal.isLinked && activeResult.goalTarget > 0;
  const goalPct = hasLinkedGoal
    ? (activeResult.projectedCorpus / activeResult.goalTarget) * 100
    : 0;
  const projectedProgress = Math.min(100, goalPct);
  const activeGoalDisplay = formatGoalStatus(activeResult, hasLinkedGoal);

  const selectedDecisionAcrossRates = DEFAULT_RETURN_RATES.map((rate) => {
    const match = allRateResults.find(
      (candidate) => candidate.annualReturnRate === rate && candidate.scenario === selectedDecision,
    );
    return { rate, result: match ?? activeResult };
  });

  const sensitivityChartData = selectedDecisionAcrossRates.map(({ rate, result }) => ({
    label: `${Math.round(rate * 100)}%`,
    rate,
    corpus: Math.round(result.projectedCorpus),
    isMet: hasLinkedGoal ? result.goalStatus !== "shortfall" : true,
  }));

  return (
    <div className="finlit-enter space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="pill-glass inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium"
        >
          <ArrowLeft size={14} /> Back to Decision Centre
        </button>
        <span
          className="max-w-full truncate rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-zinc-300"
          title={item.name}
        >
          {item.name}
        </span>
      </div>

      {/* Hero Summary + Goal Attainment Ring */}
      <section className="glass-panel rounded-2xl p-4 sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center sm:gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
              Goal Impact
            </p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-white sm:text-3xl">
              {decisionMeta.title} SIP for{" "}
              {selectedDecision === "pause"
                ? "3 months"
                : selectedDecision === "continue"
                  ? "full horizon"
                  : "1 month"}{" "}
              · {item.goal.name}
            </h1>
            <p className="mt-1 text-xs font-light text-zinc-300 sm:text-sm">
              {decisionMeta.summary}
            </p>
            {isCombinedGoal && (
              <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-violet-400/25 bg-violet-500/10 px-3 py-1.5 text-xs text-violet-100">
                Combined goal portfolio ({goalContext!.linkedInvestmentCount} investments) ·
                Simulating <b className="text-white">{item.name}</b> while other linked SIPs
                continue ({inr(siblingMonthlySip)}/mo).
              </p>
            )}
          </div>
          <div className="flex w-full items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 sm:w-auto sm:shrink-0">
            <GoalRing
              pct={goalPct}
              isMet={hasLinkedGoal ? activeResult.goalStatus !== "shortfall" : false}
            />
            <div className="text-xs">
              <p className="text-zinc-400">
                {hasLinkedGoal ? `Target ${inr(activeResult.goalTarget)}` : "No goal target"}
              </p>
              <p className={`mt-1 text-sm font-bold ${activeGoalDisplay.className}`}>
                {activeGoalDisplay.text}
              </p>
              <p className="mt-1 flex items-center gap-1 text-xs text-zinc-400">
                <Clock3 size={12} /> {durationYears}-yr ({durationMonths}-mo){" "}
                {item.source === "personal" && item.goal.isLinked ? "goal horizon" : "assumption"}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <p className="text-xs text-zinc-400">Projected corpus</p>
            <p className="mt-1 text-base font-bold text-white sm:text-lg">
              {inr(activeResult.projectedCorpus)}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <p className="text-xs text-zinc-400">Total contributions</p>
            <p className="mt-1 text-base font-bold text-white sm:text-lg">
              {inr(activeResult.totalContributions)}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <p className="text-xs text-zinc-400">Estimated gains</p>
            <p className="mt-1 text-base font-bold text-emerald-400 sm:text-lg">
              {inr(activeResult.estimatedGains)}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
            <p className="text-xs text-zinc-400">Vs. Continue</p>
            <p className="mt-1 text-base font-bold text-amber-300 sm:text-lg">
              {activeResult.differenceVsContinue === 0
                ? "Baseline"
                : `−${inr(Math.abs(activeResult.differenceVsContinue))}`}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 text-xs text-zinc-400">
          <span>
            {isCombinedGoal
              ? `Combined value ${inr(currentValue)} · Selected SIP ${inr(monthlySip)}/mo + Siblings ${inr(siblingMonthlySip)}/mo`
              : `Current value ${inr(currentValue)} · SIP ${inr(monthlySip)}/mo`}
          </span>
          <span className={`font-semibold ${activeGoalDisplay.className}`}>
            {activeGoalDisplay.text}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={`${item.goal.name} projected goal progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={projectedProgress}
          className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-400 transition-[width]"
            style={{ width: `${projectedProgress}%` }}
          />
        </div>
      </section>

      {/* 8-Year Wealth Trajectory Area Chart */}
      <section className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Target size={16} className="text-violet-400" />
              {durationYears}-Year Wealth Trajectory ({Math.round(selectedRate * 100)}% assumed
              return)
            </h2>
            <p className="text-xs text-zinc-400">
              Compounding path of Continue vs. {decisionMeta.shortTitle} relative to your goal
              target
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Continue
            </span>
            {selectedDecision !== "continue" && (
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-violet-400" />{" "}
                {decisionMeta.shortTitle}
              </span>
            )}
            {hasLinkedGoal && (
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 bg-amber-300" /> Goal (
                {formatCompactInr(activeResult.goalTarget)})
              </span>
            )}
          </div>
        </div>

        <div className="mt-4 h-64 w-full">
          <ClientChart height={256} fallbackWidth={640}>
            <AreaChart data={[...trajectory]} margin={{ top: 12, right: 16, left: -4, bottom: 0 }}>
              <defs>
                <linearGradient id="continueFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#34d399" stopOpacity="0.32" />
                  <stop offset="95%" stopColor="#34d399" stopOpacity="0.02" />
                </linearGradient>
                <linearGradient id="selectedFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#a78bfa" stopOpacity="0.32" />
                  <stop offset="95%" stopColor="#a78bfa" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="rgba(255,255,255,0.08)"
                vertical={false}
              />
              <XAxis
                dataKey="label"
                interval="preserveStartEnd"
                tick={{ fill: "#a1a1aa", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={formatCompactInr}
                tick={{ fill: "#a1a1aa", fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                formatter={(val, name) => [
                  inr(Number(val)),
                  name === "continueCorpus" ? "Continue (Baseline)" : decisionMeta.shortTitle,
                ]}
                cursor={DARK_AREA_TOOLTIP_CURSOR}
                {...DARK_TOOLTIP_STYLE}
              />
              {hasLinkedGoal && (
                <ReferenceLine
                  y={activeResult.goalTarget}
                  stroke="#fbbf24"
                  strokeDasharray="5 5"
                  strokeWidth={1.5}
                />
              )}
              <Area
                type="monotone"
                dataKey="continueCorpus"
                stroke="#34d399"
                strokeWidth={2.5}
                fill="url(#continueFill)"
              />
              {selectedDecision !== "continue" && (
                <Area
                  type="monotone"
                  dataKey="selectedCorpus"
                  stroke="#a78bfa"
                  strokeWidth={2.5}
                  strokeDasharray="4 3"
                  fill="url(#selectedFill)"
                />
              )}
            </AreaChart>
          </ClientChart>
        </div>
      </section>

      {/* Return Sensitivity Bar + Rate Cards */}
      <section aria-labelledby="impact-rates-title" className="glass-panel rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="impact-rates-title" className="text-sm font-semibold text-white">
            Impact across illustrative annual return rates
          </h2>
          <span className="text-xs text-zinc-400">
            Select a rate · Hypothetical only, not guaranteed
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="h-44 w-full rounded-xl border border-white/10 bg-white/[0.02] p-3">
            <ClientChart height={152} fallbackWidth={320}>
              <BarChart
                data={sensitivityChartData}
                margin={{ top: 8, right: 10, left: -10, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(255,255,255,0.08)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#d4d4d8", fontSize: 13 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactInr}
                  tick={{ fill: "#a1a1aa", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                {hasLinkedGoal && (
                  <ReferenceLine
                    y={activeResult.goalTarget}
                    stroke="#fbbf24"
                    strokeDasharray="4 4"
                  />
                )}
                <Tooltip
                  formatter={(val) => [inr(Number(val)), decisionMeta.shortTitle]}
                  cursor={DARK_BAR_TOOLTIP_CURSOR}
                  {...DARK_TOOLTIP_STYLE}
                />
                <Bar dataKey="corpus" radius={[6, 6, 0, 0]}>
                  {sensitivityChartData.map((entry) => (
                    <Cell
                      key={entry.label}
                      fill={
                        entry.rate === selectedRate
                          ? entry.isMet
                            ? "#34d399"
                            : "#a78bfa"
                          : "rgba(167, 139, 250, 0.45)"
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ClientChart>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3 lg:grid-cols-1">
            {selectedDecisionAcrossRates.map(({ rate, result }) => {
              const isSelected = rate === selectedRate;
              const goalDisplay = formatGoalStatus(result, hasLinkedGoal);
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onSelectRate(rate)}
                  aria-pressed={isSelected}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left transition md:flex-col md:items-start lg:flex-row lg:items-center ${
                    isSelected
                      ? "border-violet-400 bg-violet-500/12 ring-1 ring-violet-400"
                      : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold text-white">{Math.round(rate * 100)}% return</p>
                    <p className={`text-xs font-medium ${goalDisplay.className}`}>
                      {goalDisplay.text}
                    </p>
                  </div>
                  <p className="text-sm font-bold text-white">{inr(result.projectedCorpus)}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Scenario Recap Bars */}
      <section
        aria-labelledby="impact-comparison-title"
        className="glass-panel rounded-2xl p-4 sm:p-5"
      >
        <h2 id="impact-comparison-title" className="text-sm font-semibold text-white">
          All scenarios at {Math.round(selectedRate * 100)}% assumed return
        </h2>
        <div className="mt-3 divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.02]">
          {SIP_SCENARIO_IDS.map((scenarioId) => {
            const scenarioResult = scenarioResults[scenarioId];
            const isSelected = scenarioId === selectedDecision;
            const goalDisplay = formatGoalStatus(scenarioResult, hasLinkedGoal);
            return (
              <div
                key={scenarioId}
                className={`flex flex-col gap-2 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between ${
                  isSelected ? "bg-violet-500/10 font-semibold" : ""
                }`}
              >
                <div>
                  <span className="text-sm font-semibold text-white">
                    {SCENARIO_META[scenarioId].shortTitle}
                  </span>
                  {isSelected && <span className="ml-2 text-violet-300">(Selected)</span>}
                </div>
                <div className="grid grid-cols-3 gap-2 text-zinc-300 sm:flex sm:items-center sm:gap-4 sm:text-right">
                  <span>{inr(scenarioResult.projectedCorpus)}</span>
                  <span className="text-amber-300">
                    {scenarioResult.differenceVsContinue === 0
                      ? "Baseline"
                      : `−${inr(Math.abs(scenarioResult.differenceVsContinue))}`}
                  </span>
                  <span className={`text-right ${goalDisplay.className}`}>{goalDisplay.text}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* AI Co-Pilot Plain-Language Explanation */}
      <section aria-labelledby="ai-copilot-title" className="glass-panel rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2
              id="ai-copilot-title"
              className="flex items-center gap-2 text-sm font-semibold text-white"
            >
              <Sparkles size={16} className="text-violet-300" /> AI Co-Pilot Explanation
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Explains your calculated SIP impact in plain language using only the figures above.
            </p>
            {item.source === "personal" &&
              personalQuota &&
              personalQuota.remaining !== null &&
              personalQuota.remaining > 0 && (
                <p className="mt-1 text-xs text-violet-300">
                  {personalQuota.remaining === 2
                    ? "2 AI consultations available"
                    : "1 AI consultation remaining"}
                </p>
              )}
          </div>
          <button
            type="button"
            onClick={onExplain}
            disabled={Boolean(aiDisabledReason) || aiState.status === "loading"}
            aria-busy={aiState.status === "loading"}
            className="pill-primary inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60"
          >
            {aiState.status === "loading" ? (
              <>
                <Loader2 size={14} className="animate-spin" /> Explaining...
              </>
            ) : (
              <>
                <Sparkles size={14} /> Explain this decision
              </>
            )}
          </button>
        </div>

        {aiDisabledReason && (
          <p className="mt-3 rounded-xl border border-amber-400/20 bg-amber-400/10 px-4 py-2.5 text-xs text-amber-100">
            {aiDisabledReason}
          </p>
        )}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!aiDisabledReason) {
              onExplain();
            }
          }}
          className="mt-3 flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            value={aiState.customQuestion}
            disabled={Boolean(aiDisabledReason) || aiState.status === "loading"}
            onChange={(event) => onCustomQuestionChange(event.target.value)}
            maxLength={MAX_CUSTOM_AI_QUESTION_LENGTH}
            placeholder="Optional: ask a short question (e.g. Why is pause costlier than skip?)"
            aria-label="Ask AI Co-Pilot a question"
            className="h-10 flex-1 rounded-full border border-white/10 bg-white/[0.04] px-4 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={Boolean(aiDisabledReason) || aiState.status === "loading"}
            className="pill-glass inline-flex h-10 shrink-0 items-center justify-center rounded-full px-4 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60"
          >
            Ask Co-Pilot
          </button>
        </form>

        {aiState.status === "loading" && (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs text-zinc-300"
          >
            <Loader2 size={14} className="animate-spin text-violet-300" />
            <span>Generating plain-language explanation from your calculated results...</span>
          </div>
        )}

        {aiState.status === "success" && aiState.text && (
          <div className="mt-3 rounded-xl border border-violet-400/25 bg-violet-500/10 p-4 text-sm leading-relaxed text-zinc-100">
            <p>{aiState.text}</p>
            <p className="mt-2 text-xs text-zinc-400">
              Educational explanation only · Based strictly on FinLit&apos;s SIP calculations.
            </p>
          </div>
        )}

        {aiState.status === "error" && (
          <div
            role="alert"
            className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
          >
            <div className="flex items-center gap-2">
              <AlertCircle size={15} className="shrink-0 text-rose-300" />
              <span>
                {aiState.error ?? "AI assistant is temporarily unavailable."} Your calculated
                numbers above remain accurate.
              </span>
            </div>
            {!personalQuota?.isBlocked && (
              <button
                type="button"
                onClick={onExplain}
                className="pill-glass inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-white"
              >
                <RotateCcw size={13} /> Retry
              </button>
            )}
          </div>
        )}
      </section>

      <div className="flex flex-col-reverse items-stretch justify-between gap-2.5 sm:flex-row sm:items-center sm:gap-3">
        <button
          type="button"
          onClick={onBack}
          className="pill-glass inline-flex h-11 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-medium sm:w-auto"
        >
          <ArrowLeft size={16} /> Back to Decision Centre
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="pill-primary inline-flex h-11 w-full items-center justify-center gap-2 rounded-full px-6 text-sm font-semibold sm:w-auto"
        >
          Confirm Decision <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
