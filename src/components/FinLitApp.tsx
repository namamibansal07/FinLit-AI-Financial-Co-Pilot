import { useRef, useState } from "react";
import { ArrowLeft, CalendarClock, CheckCircle2 } from "lucide-react";
import { CoPilot } from "@/components/CoPilot";
import { Dashboard } from "@/components/Dashboard";
import { GlobeBackdrop } from "@/components/GlobeBackdrop";
import { type AiExplanationState, GoalImpact } from "@/components/GoalImpact";
import { askGroq } from "@/lib/ai.functions";
import { FUNDS, type Fund, inr, num } from "@/lib/funds";
import { ILLUSTRATIVE_DURATION_MONTHS, buildWealthTrajectory } from "@/lib/sip-charts";
import {
  DEFAULT_RETURN_RATES,
  compareAllScenarios,
  compareScenariosForRate,
  type SipScenarioId,
  type SipScenarioResult,
  type SipSimulationInput,
} from "@/lib/sip-engine";

type View = "dashboard" | "decision" | "impact" | "confirmation";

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

export function FinLitApp() {
  const [view, setView] = useState<View>("dashboard");
  const [fund, setFund] = useState<Fund>(FUNDS[0]!);
  const [selectedDecision, setSelectedDecision] = useState<SipScenarioId | null>(null);
  const [selectedRate, setSelectedRate] = useState<SupportedReturnRate>(DEFAULT_RETURN_RATES[1]);
  const [stepAmt, setStepAmt] = useState(num(FUNDS[0]!.sip));
  const [aiState, setAiState] = useState<AiExplanationState>(INITIAL_AI_STATE);
  const latestAiTokenRef = useRef(0);
  const inFlightAiTokenRef = useRef<number | null>(null);
  const lastSuccessKeyRef = useRef<string | null>(null);

  const simulationInput: SipSimulationInput = {
    currentValue: num(fund.current),
    monthlySip: num(fund.sip),
    durationMonths: ILLUSTRATIVE_DURATION_MONTHS,
    targetCorpus: fund.goal.target,
  };
  const scenarioResults = compareScenariosForRate(simulationInput, selectedRate);
  const allRateResults = compareAllScenarios(simulationInput, DEFAULT_RETURN_RATES);
  const activeDecision: SipScenarioId = selectedDecision ?? "continue";
  const trajectory = buildWealthTrajectory(simulationInput, selectedRate, activeDecision);

  const resetAiResult = () => {
    latestAiTokenRef.current += 1;
    inFlightAiTokenRef.current = null;
    lastSuccessKeyRef.current = null;
    setAiState(INITIAL_AI_STATE);
  };

  const handleSelectRate = (rate: number) => {
    if (rate === selectedRate || !isSupportedReturnRate(rate)) return;
    setSelectedRate(rate);
    resetAiResult();
  };

  const handleExplainDecision = async () => {
    if (inFlightAiTokenRef.current !== null) return;

    const trimmedQuestion = aiState.customQuestion.trim();
    const requestKey = `${fund.code}|${activeDecision}|${selectedRate}|${trimmedQuestion}`;
    if (aiState.status === "success" && lastSuccessKeyRef.current === requestKey) {
      return;
    }

    const requestToken = ++latestAiTokenRef.current;
    inFlightAiTokenRef.current = requestToken;
    setAiState((prev) => ({ ...prev, status: "loading", text: null, error: null }));

    try {
      const response = await askGroq({
        data: {
          fundCode: fund.code,
          decision: activeDecision,
          annualReturnRate: selectedRate,
          ...(trimmedQuestion ? { customQuestion: trimmedQuestion } : {}),
        },
      });
      if (latestAiTokenRef.current !== requestToken) return;

      if (response.error || !response.text) {
        setAiState((prev) => ({
          ...prev,
          status: "error",
          text: null,
          error: response.error ?? "AI assistant is temporarily unavailable.",
        }));
        return;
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

  const activeStepIndex = STEPS.findIndex((step) => step.id === view);

  return (
    <div className="relative min-h-screen text-white">
      <GlobeBackdrop />

      <div className="relative z-10 flex min-h-screen flex-col">
        <header className="sticky top-0 z-20 border-b border-white/10 bg-black/65 backdrop-blur-xl">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-3.5 py-3 sm:px-6 sm:py-3.5">
            <button
              type="button"
              onClick={() => setView("dashboard")}
              className="inline-flex shrink-0 items-center gap-2.5 text-left text-lg font-extrabold tracking-tight text-white sm:text-2xl"
            >
              <span
                aria-hidden="true"
                className="grid h-8 w-8 place-items-center rounded-xl border border-white/15 bg-gradient-to-br from-violet-500/30 via-violet-500/10 to-emerald-400/20 shadow-[0_0_20px_rgba(167,139,250,0.22)]"
              >
                <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none">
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

            <nav aria-label="Workflow steps" className="hidden items-center gap-1.5 sm:flex">
              {STEPS.map((step, index) => {
                const isCurrent = step.id === view;
                const isCompleted = index < activeStepIndex;
                return (
                  <span
                    key={step.id}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                      isCurrent
                        ? "bg-white text-black"
                        : isCompleted
                          ? "border border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                          : "border border-white/10 bg-white/[0.04] text-zinc-400"
                    }`}
                  >
                    <span>{step.num}.</span>
                    <span>{step.label}</span>
                  </span>
                );
              })}
            </nav>

            <span className="shrink-0 rounded-full border border-white/10 bg-[#181818] px-3 py-1 text-[11px] font-medium text-zinc-200 sm:text-xs">
              SIP Co-Pilot
            </span>
          </div>

          <nav
            aria-label="Mobile workflow steps"
            className="mx-auto grid max-w-5xl grid-cols-4 gap-1 border-t border-white/5 px-3 py-2 sm:hidden"
          >
            {STEPS.map((step, index) => {
              const isCurrent = step.id === view;
              const isCompleted = index < activeStepIndex;
              return (
                <span
                  key={step.id}
                  className={`inline-flex items-center justify-center gap-1 truncate rounded-full px-1.5 py-1 text-[10px] font-medium transition ${
                    isCurrent
                      ? "bg-white text-black"
                      : isCompleted
                        ? "border border-emerald-400/30 bg-emerald-400/10 text-emerald-300"
                        : "border border-white/10 bg-white/[0.04] text-zinc-400"
                  }`}
                >
                  <span>{step.num}.</span>
                  <span className="truncate">{step.label}</span>
                </span>
              );
            })}
          </nav>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-3.5 py-5 sm:px-6 sm:py-9">
          <div key={view}>
            {view === "dashboard" && (
              <Dashboard
                onPause={(selectedFund) => {
                  setFund(selectedFund);
                  setSelectedDecision(null);
                  setStepAmt(num(selectedFund.sip));
                  resetAiResult();
                  setView("decision");
                }}
              />
            )}
            {view === "decision" && (
              <CoPilot
                fund={fund}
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
            {view === "impact" && (
              <GoalImpact
                fund={fund}
                selectedDecision={activeDecision}
                selectedRate={selectedRate}
                durationMonths={ILLUSTRATIVE_DURATION_MONTHS}
                scenarioResults={scenarioResults}
                allRateResults={allRateResults}
                trajectory={trajectory}
                aiState={aiState}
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
            {view === "confirmation" && (
              <Resolution
                fund={fund}
                decision={activeDecision}
                stepAmt={stepAmt}
                selectedResult={scenarioResults[activeDecision]}
                onBack={() => setView("impact")}
                onReset={() => setView("dashboard")}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

function Resolution({
  fund,
  decision,
  stepAmt,
  selectedResult,
  onBack,
  onReset,
}: {
  fund: Fund;
  decision: SipScenarioId;
  stepAmt: number;
  selectedResult: SipScenarioResult;
  onBack: () => void;
  onReset: () => void;
}) {
  const originalSip = num(fund.sip);
  const currentValue = num(fund.current);
  const totalCorpus = Math.max(1, selectedResult.projectedCorpus);
  const startPct = (currentValue / totalCorpus) * 100;
  const contribPct = (selectedResult.totalContributions / totalCorpus) * 100;
  const gainsPct = Math.max(0, 100 - startPct - contribPct);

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
        {fund.name} · {fund.goal.name} goal
      </p>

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

        <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-3 sm:text-[11px]">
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
