import { useEffect, useState } from "react";
import {
  ArrowRight,
  Compass,
  FolderPlus,
  PlusCircle,
  Sparkles,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { inr } from "@/lib/funds";
import {
  type CreateFinancialGoalInput,
  type CreateInvestmentInput,
  type FinancialGoal,
  type PortfolioMutationResult,
  createFinancialGoalSchema,
  createInvestmentSchema,
  formatDurationLabel,
} from "@/lib/portfolio.types";

type PortfolioEmptyStateProps = {
  goals: readonly FinancialGoal[];
  onAddInvestment: () => void;
  onAddGoal: () => void;
  onDeleteGoal?: ((goalId: string) => Promise<void>) | undefined;
  deletingGoalId?: string | null | undefined;
  statusMessage?: string | null | undefined;
  errorMessage?: string | null | undefined;
};

export function PortfolioEmptyState({
  goals,
  onAddInvestment,
  onAddGoal,
  onDeleteGoal,
  deletingGoalId,
  statusMessage,
  errorMessage,
}: PortfolioEmptyStateProps) {
  return (
    <div className="finlit-enter space-y-6">
      <section
        aria-labelledby="onboarding-heading"
        className="glass-panel relative overflow-hidden rounded-3xl p-6 sm:p-10"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-violet-500/15 blur-3xl"
        />
        <div className="relative max-w-2xl space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1 text-xs font-medium text-violet-200">
            <Sparkles size={13} className="text-violet-300" /> Personal Portfolio
          </div>
          <h1
            id="onboarding-heading"
            className="text-2xl font-semibold tracking-tight text-white sm:text-4xl"
          >
            Start your finance journey.
          </h1>
          <p className="text-sm leading-relaxed text-zinc-300 sm:text-base">
            Add your investments and financial goals to unlock personalised insights.
          </p>

          {statusMessage && (
            <p
              aria-live="polite"
              className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-200"
            >
              {statusMessage}
            </p>
          )}
          {errorMessage && (
            <p
              aria-live="polite"
              className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-200"
            >
              {errorMessage}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onAddInvestment}
              className="pill-primary inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition"
            >
              <PlusCircle size={16} /> Add your first investment <ArrowRight size={15} />
            </button>
            <button
              type="button"
              onClick={onAddGoal}
              className="pill-glass inline-flex min-h-11 items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium text-white transition"
            >
              <FolderPlus size={16} /> Create a financial goal
            </button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-violet-300">
            <Target size={14} /> 1. Set clear targets
          </div>
          <p className="mt-2 text-xs leading-relaxed text-zinc-300">
            Create financial goals with realistic target amounts and timelines in months.
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
            <PlusCircle size={14} /> 2. Track real holdings
          </div>
          <p className="mt-2 text-xs leading-relaxed text-zinc-300">
            Enter your mutual fund values, invested principal, and monthly SIP commitments.
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
            <Compass size={14} /> 3. Stress-test SIP choices
          </div>
          <p className="mt-2 text-xs leading-relaxed text-zinc-300">
            Simulate Continue, Reduce, Skip, or Pause scenarios using your own portfolio figures.
          </p>
        </div>
      </section>

      {goals.length > 0 && (
        <section aria-labelledby="saved-goals-heading" className="glass-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="saved-goals-heading" className="text-sm font-semibold text-white">
                Your Financial Goals ({goals.length})
              </h2>
              <p className="text-xs text-zinc-400">
                Link an investment to any saved goal to see projected surplus or shortfall.
              </p>
            </div>
            <button
              type="button"
              onClick={onAddInvestment}
              className="pill-glass inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-white"
            >
              <PlusCircle size={13} /> Link an investment
            </button>
          </div>
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {goals.map((goal) => {
              const isDeleting = deletingGoalId === goal.id;
              return (
                <li
                  key={goal.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white">{goal.name}</p>
                    <p className="mt-1 text-xs text-zinc-300">
                      Target <b className="text-white">{inr(goal.targetCorpus)}</b>
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      Horizon: {formatDurationLabel(goal.durationMonths)}
                    </p>
                  </div>
                  {onDeleteGoal && (
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => void onDeleteGoal(goal.id)}
                      aria-label={`Delete goal ${goal.name}`}
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-rose-300 disabled:opacity-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

type GoalFormModalProps = {
  open: boolean;
  onClose: () => void;
  onCreateGoal: (
    input: CreateFinancialGoalInput,
  ) => Promise<PortfolioMutationResult<FinancialGoal>>;
};

export function GoalFormModal({ open, onClose, onCreateGoal }: GoalFormModalProps) {
  const [name, setName] = useState("");
  const [targetCorpus, setTargetCorpus] = useState("");
  const [durationMonths, setDurationMonths] = useState("60");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleClose = () => {
    if (submitting) return;
    setError(null);
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const candidate = {
      name,
      targetCorpus,
      durationMonths,
    };

    const parsed = createFinancialGoalSchema.safeParse(candidate);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the goal details.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await onCreateGoal(parsed.data);
      if (result.error) {
        setError(result.error);
        return;
      }
      setName("");
      setTargetCorpus("");
      setDurationMonths("60");
      onClose();
    } catch {
      setError("Unable to save financial goal right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="goal-modal-title"
        className="glass-panel w-full max-w-md rounded-2xl border border-white/15 bg-zinc-950/95 p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="goal-modal-title" className="text-lg font-semibold text-white">
              Create a financial goal
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Define a target corpus and timeline so your SIP scenarios measure real progress.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close goal modal"
            className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} noValidate className="mt-5 space-y-4">
          <div>
            <label htmlFor="goal-name" className="block text-xs font-medium text-zinc-200">
              Goal name <span className="text-rose-400">*</span>
            </label>
            <input
              id="goal-name"
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Child Education or House Down Payment"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="goal-target" className="block text-xs font-medium text-zinc-200">
                Target amount (₹) <span className="text-rose-400">*</span>
              </label>
              <input
                id="goal-target"
                type="number"
                required
                min={1}
                step="any"
                value={targetCorpus}
                onChange={(event) => setTargetCorpus(event.target.value)}
                placeholder="1000000"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="goal-duration" className="block text-xs font-medium text-zinc-200">
                Duration (months) <span className="text-rose-400">*</span>
              </label>
              <input
                id="goal-duration"
                type="number"
                required
                min={1}
                max={1200}
                step={1}
                value={durationMonths}
                onChange={(event) => setDurationMonths(event.target.value)}
                placeholder="60"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { label: "1 yr (12m)", months: "12" },
              { label: "3 yrs (36m)", months: "36" },
              { label: "5 yrs (60m)", months: "60" },
              { label: "8 yrs (96m)", months: "96" },
            ].map((preset) => (
              <button
                key={preset.months}
                type="button"
                onClick={() => setDurationMonths(preset.months)}
                className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                  durationMonths === preset.months
                    ? "border-violet-400 bg-violet-500/20 text-violet-200"
                    : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {error && (
            <p
              aria-live="polite"
              className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleClose}
              className="pill-glass h-10 rounded-full px-4 text-xs font-medium text-zinc-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="pill-primary h-10 rounded-full px-5 text-xs font-semibold disabled:opacity-60"
            >
              {submitting ? "Saving goal..." : "Save financial goal"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

type InvestmentFormModalProps = {
  open: boolean;
  goals: readonly FinancialGoal[];
  onClose: () => void;
  onCreateInvestment: (input: CreateInvestmentInput) => Promise<PortfolioMutationResult<unknown>>;
  onSwitchToCreateGoal?: (() => void) | undefined;
};

export function InvestmentFormModal({
  open,
  goals,
  onClose,
  onCreateInvestment,
  onSwitchToCreateGoal,
}: InvestmentFormModalProps) {
  const [fundName, setFundName] = useState("");
  const [currentValue, setCurrentValue] = useState("");
  const [investedAmount, setInvestedAmount] = useState("");
  const [monthlySip, setMonthlySip] = useState("");
  const [goalId, setGoalId] = useState("");
  const [sipDay, setSipDay] = useState("");
  const [amfiCode, setAmfiCode] = useState("");
  const [category, setCategory] = useState("");
  const [riskLevel, setRiskLevel] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const resetForm = () => {
    setFundName("");
    setCurrentValue("");
    setInvestedAmount("");
    setMonthlySip("");
    setGoalId("");
    setSipDay("");
    setAmfiCode("");
    setCategory("");
    setRiskLevel("");
    setError(null);
  };

  const handleClose = () => {
    if (submitting) return;
    setError(null);
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const parsed = createInvestmentSchema.safeParse({
      fundName,
      goalId,
      amfiCode,
      category,
      riskLevel,
      currentValue,
      investedAmount,
      monthlySip,
      sipDay,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check your investment details.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await onCreateInvestment(parsed.data);
      if (result.error) {
        setError(result.error);
        return;
      }
      resetForm();
      onClose();
    } catch {
      setError("Unable to save investment right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="investment-modal-title"
        className="glass-panel my-auto w-full max-w-lg rounded-2xl border border-white/15 bg-zinc-950/95 p-6 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="investment-modal-title" className="text-lg font-semibold text-white">
              Add an investment
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Enter your fund details to view personalised projections and SIP scenarios.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close investment modal"
            className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} noValidate className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="investment-fund-name"
              className="block text-xs font-medium text-zinc-200"
            >
              Fund or investment name <span className="text-rose-400">*</span>
            </label>
            <input
              id="investment-fund-name"
              type="text"
              required
              maxLength={160}
              value={fundName}
              onChange={(event) => setFundName(event.target.value)}
              placeholder="e.g. Nifty 50 Index Direct Growth"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="investment-current"
                className="block text-xs font-medium text-zinc-200"
              >
                Current value (₹) <span className="text-rose-400">*</span>
              </label>
              <input
                id="investment-current"
                type="number"
                required
                min={0}
                step="any"
                value={currentValue}
                onChange={(event) => setCurrentValue(event.target.value)}
                placeholder="150000"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="investment-invested"
                className="block text-xs font-medium text-zinc-200"
              >
                Invested amount (₹) <span className="text-rose-400">*</span>
              </label>
              <input
                id="investment-invested"
                type="number"
                required
                min={0}
                step="any"
                value={investedAmount}
                onChange={(event) => setInvestedAmount(event.target.value)}
                placeholder="120000"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="investment-sip" className="block text-xs font-medium text-zinc-200">
                Monthly SIP (₹) <span className="text-rose-400">*</span>
              </label>
              <input
                id="investment-sip"
                type="number"
                required
                min={0}
                step="any"
                value={monthlySip}
                onChange={(event) => setMonthlySip(event.target.value)}
                placeholder="5000"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="investment-goal"
                  className="block text-xs font-medium text-zinc-200"
                >
                  Linked financial goal
                </label>
                {onSwitchToCreateGoal && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onSwitchToCreateGoal();
                    }}
                    className="text-[11px] font-medium text-violet-300 hover:text-violet-200"
                  >
                    + New goal
                  </button>
                )}
              </div>
              <select
                id="investment-goal"
                value={goalId}
                onChange={(event) => setGoalId(event.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-sm text-white focus:border-violet-400 focus:outline-none"
              >
                <option value="">No linked goal</option>
                {goals.map((goal) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.name} ({inr(goal.targetCorpus)} · {goal.durationMonths}m)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="investment-sip-day"
                className="block text-xs font-medium text-zinc-200"
              >
                SIP day (1–28, optional)
              </label>
              <input
                id="investment-sip-day"
                type="number"
                min={1}
                max={28}
                step={1}
                value={sipDay}
                onChange={(event) => setSipDay(event.target.value)}
                placeholder="e.g. 5"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="investment-amfi" className="block text-xs font-medium text-zinc-200">
                AMFI code (optional)
              </label>
              <input
                id="investment-amfi"
                type="text"
                maxLength={32}
                value={amfiCode}
                onChange={(event) => setAmfiCode(event.target.value)}
                placeholder="e.g. 120716"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="investment-category"
                className="block text-xs font-medium text-zinc-200"
              >
                Category (optional)
              </label>
              <input
                id="investment-category"
                type="text"
                maxLength={80}
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                placeholder="e.g. Index Fund"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="investment-risk" className="block text-xs font-medium text-zinc-200">
                Risk level (optional)
              </label>
              <input
                id="investment-risk"
                type="text"
                maxLength={40}
                value={riskLevel}
                onChange={(event) => setRiskLevel(event.target.value)}
                placeholder="e.g. Moderate"
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-violet-400 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <p
              aria-live="polite"
              className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleClose}
              className="pill-glass h-10 rounded-full px-4 text-xs font-medium text-zinc-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="pill-primary h-10 rounded-full px-5 text-xs font-semibold disabled:opacity-60"
            >
              {submitting ? "Saving investment..." : "Save investment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
