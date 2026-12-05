import { FolderPlus, PauseCircle, PlusCircle, Sparkles, Trash2, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, Tooltip, XAxis, YAxis } from "recharts";
import { ClientChart } from "@/components/ClientChart";
import { inr, lakh } from "@/lib/funds";
import {
  type FinancialGoal,
  type PortfolioItem,
  formatDurationLabel,
  formatReturnPercentageLabel,
  sampleFundsToPortfolioItems,
  summarizePortfolioGoals,
} from "@/lib/portfolio.types";
import { DARK_BAR_TOOLTIP_CURSOR, DARK_TOOLTIP_STYLE, formatCompactInr } from "@/lib/sip-charts";

const FUND_COLORS = ["#a78bfa", "#34d399", "#38bdf8", "#fbbf24", "#f472b6", "#22d3ee"];

const SPARKS = [
  [4, 6, 5, 8, 7, 10, 12],
  [3, 5, 7, 6, 9, 11, 13],
  [5, 4, 7, 9, 8, 12, 14],
  [4, 5, 5, 7, 8, 9, 11],
];

function MiniSpark({ data, color, id }: { data: number[]; color: string; id: string }) {
  const max = Math.max(...data);
  const min = Math.min(...data);
  const span = Math.max(1, max - min);
  const pts = data
    .map((v, i) => `${(i / (data.length - 1)) * 68},${22 - ((v - min) / span) * 18 - 2}`)
    .join(" ");
  const areaPts = `0,24 ${pts} 68,24`;

  return (
    <svg viewBox="0 0 68 24" className="h-7 w-20 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={areaPts} fill={`url(#${id})`} />
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function formatSignedCurrency(amount: number): { text: string; className: string } {
  if (amount >= 0) {
    return { text: `+${inr(amount)}`, className: "text-emerald-400" };
  }
  return { text: `−${inr(Math.abs(amount))}`, className: "text-rose-400" };
}

export type DashboardProps = {
  items?: readonly PortfolioItem[] | undefined;
  goals?: readonly FinancialGoal[] | undefined;
  isPersonal?: boolean | undefined;
  onPause: (fund: PortfolioItem) => void;
  onAddInvestment?: (() => void) | undefined;
  onAddGoal?: (() => void) | undefined;
  onDeleteInvestment?: ((investmentId: string) => Promise<void>) | undefined;
  onDeleteGoal?: ((goalId: string) => Promise<void>) | undefined;
  deletingInvestmentId?: string | null | undefined;
  deletingGoalId?: string | null | undefined;
  statusMessage?: string | null | undefined;
  errorMessage?: string | null | undefined;
};

export function Dashboard({
  items,
  goals = [],
  isPersonal = false,
  onPause,
  onAddInvestment,
  onAddGoal,
  onDeleteInvestment,
  onDeleteGoal,
  deletingInvestmentId,
  deletingGoalId,
  statusMessage,
  errorMessage,
}: DashboardProps) {
  const portfolioItems = items ?? sampleFundsToPortfolioItems();

  const totalCurrent = portfolioItems.reduce((t, f) => t + f.currentValue, 0);
  const totalInvested = portfolioItems.reduce((t, f) => t + f.investedAmount, 0);
  const totalSip = portfolioItems.reduce((t, f) => t + f.monthlySip, 0);
  const totalGain = totalCurrent - totalInvested;
  const returnLabel = formatReturnPercentageLabel(totalCurrent, totalInvested);
  const totalGainDisplay = formatSignedCurrency(totalGain);

  const pieData = portfolioItems.map((f, i) => ({
    id: f.id,
    name: f.name.replace(" Direct - Growth", "").replace(" - Growth", ""),
    value: f.currentValue,
    share: totalCurrent > 0 ? Math.round((f.currentValue / totalCurrent) * 100) : 0,
    color: FUND_COLORS[i % FUND_COLORS.length] ?? "#a78bfa",
  }));

  const hasPieCorpus = totalCurrent > 0;

  const barData = portfolioItems.map((f) => ({
    name: f.name.split(" ").slice(0, 2).join(" "),
    invested: f.investedAmount,
    gain: Math.max(0, f.currentValue - f.investedAmount),
  }));

  return (
    <div className="finlit-enter space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-violet-300">
            <Sparkles size={13} /> {isPersonal ? "Personal Portfolio" : "AI Decision Companion"} ·{" "}
            {portfolioItems.length} {portfolioItems.length === 1 ? "SIP" : "active SIPs"}
          </span>
          <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-white sm:text-4xl">
            My Investments
          </h1>
          <p className="mt-1 text-xs font-light text-zinc-300 sm:text-sm">
            Track portfolio growth, goal progress, and simulate any SIP change before pausing.
          </p>
        </div>

        {isPersonal && (onAddInvestment || onAddGoal) && (
          <div className="flex flex-wrap items-center gap-2">
            {onAddGoal && (
              <button
                type="button"
                onClick={onAddGoal}
                className="pill-glass inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-white"
              >
                <FolderPlus size={14} /> Create a financial goal
              </button>
            )}
            {onAddInvestment && (
              <button
                type="button"
                onClick={onAddInvestment}
                className="pill-primary inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
              >
                <PlusCircle size={14} /> Add investment
              </button>
            )}
          </div>
        )}
      </div>

      {statusMessage && (
        <p
          aria-live="polite"
          className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200"
        >
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p
          aria-live="polite"
          className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-200"
        >
          {errorMessage}
        </p>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="glass-panel rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-zinc-400 sm:text-xs">Portfolio value</p>
          <p className="mt-1.5 whitespace-nowrap text-lg font-bold text-white sm:text-xl md:text-2xl">
            {inr(totalCurrent)}
          </p>
          <p
            className={`mt-1 inline-flex items-center gap-1 text-[11px] font-medium sm:text-xs ${
              totalGain >= 0 ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            <TrendingUp size={12} /> {returnLabel} overall
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-zinc-400 sm:text-xs">Total gain</p>
          <p
            className={`mt-1.5 whitespace-nowrap text-lg font-bold sm:text-xl md:text-2xl ${totalGainDisplay.className}`}
          >
            {totalGainDisplay.text}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 sm:text-xs">Unrealized wealth</p>
        </div>
        <div className="glass-panel rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-zinc-400 sm:text-xs">Total invested</p>
          <p className="mt-1.5 whitespace-nowrap text-lg font-bold text-white sm:text-xl md:text-2xl">
            {inr(totalInvested)}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 sm:text-xs">Principal deployed</p>
        </div>
        <div className="glass-panel rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-zinc-400 sm:text-xs">Monthly SIP</p>
          <p className="mt-1.5 whitespace-nowrap text-lg font-bold text-violet-300 sm:text-xl md:text-2xl">
            {inr(totalSip)}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400 sm:text-xs">
            Across {portfolioItems.length} {portfolioItems.length === 1 ? "fund" : "funds"}
          </p>
        </div>
      </section>

      {/* Two-Chart Visual Infographic Row */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Portfolio Allocation</h2>
              <p className="text-xs text-zinc-400">Share of current corpus by fund</p>
            </div>
            <span
              className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                totalGain >= 0
                  ? "bg-emerald-400/10 text-emerald-300"
                  : "bg-rose-400/10 text-rose-300"
              }`}
            >
              {returnLabel}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
            <div className="relative h-44 w-full">
              {hasPieCorpus ? (
                <ClientChart height={176} fallbackWidth={220}>
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.id} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => inr(Number(val))} {...DARK_TOOLTIP_STYLE} />
                  </PieChart>
                </ClientChart>
              ) : (
                <div className="grid h-full place-items-center rounded-full border border-dashed border-white/15 bg-white/[0.02]" />
              )}
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="text-[11px] uppercase tracking-wider text-zinc-400">Total</p>
                  <p className="text-sm font-bold text-white">{lakh(totalCurrent)}</p>
                </div>
              </div>
            </div>
            <div className="space-y-2.5 text-xs">
              {pieData.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="truncate text-zinc-200">{item.name}</span>
                  </div>
                  <span className="shrink-0 font-semibold text-white">{item.share}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Invested vs. Gains</h2>
              <p className="text-xs text-zinc-400">Principal and compounding profit per fund</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-zinc-300">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-violet-400" /> Invested
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-400" /> Gain
              </span>
            </div>
          </div>
          <div className="mt-3 h-44 w-full">
            <ClientChart height={176} fallbackWidth={380}>
              <BarChart data={barData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(255,255,255,0.08)"
                  vertical={false}
                />
                <XAxis
                  dataKey="name"
                  interval={0}
                  tickFormatter={(v) => String(v).split(" ")[0] ?? String(v)}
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
                  formatter={(val, key) => [
                    inr(Number(val)),
                    key === "invested" ? "Invested" : "Gain",
                  ]}
                  cursor={DARK_BAR_TOOLTIP_CURSOR}
                  {...DARK_TOOLTIP_STYLE}
                />
                <Bar dataKey="invested" stackId="a" fill="#8b5cf6" radius={[0, 0, 4, 4]} />
                <Bar dataKey="gain" stackId="a" fill="#34d399" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ClientChart>
          </div>
        </div>
      </section>

      {/* Fund List */}
      <section className="glass-panel overflow-hidden rounded-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5 sm:px-5">
          <h2 className="text-sm font-semibold text-white">Active SIP Plans</h2>
          <span className="text-[11px] text-zinc-400 sm:text-xs">
            Tap Pause to open Decision Centre
          </span>
        </div>
        <div className="divide-y divide-white/10">
          {portfolioItems.map((f, i) => {
            const current = f.currentValue;
            const invested = f.investedAmount;
            const gain = current - invested;
            const gainDisplay = formatSignedCurrency(gain);
            const hasTarget = f.goal.isLinked && f.goal.target > 0;
            const goalPct = hasTarget
              ? Math.min(100, Math.round((current / f.goal.target) * 100))
              : 0;
            const color = FUND_COLORS[i % FUND_COLORS.length] ?? "#a78bfa";
            const sparkData = SPARKS[i % SPARKS.length] ?? SPARKS[0]!;
            const isDeleting = deletingInvestmentId === f.id;

            return (
              <div
                key={f.id}
                className="flex flex-col gap-3 px-4 py-4 transition hover:bg-white/[0.03] sm:flex-row sm:items-center sm:gap-4 sm:px-5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
                  <span
                    className="mt-1 h-10 w-1 shrink-0 rounded-full sm:mt-0"
                    style={{ backgroundColor: color }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2 sm:block">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-semibold text-white">
                            {f.name.replace(" Direct - Growth", "").replace(" - Growth", "")}
                          </p>
                          <span className="hidden rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-xs text-zinc-300 md:inline-block">
                            {f.risk}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-zinc-400">
                          {f.category} · {inr(f.monthlySip)}/mo · {f.dateLabel}
                        </p>
                      </div>
                      <div className="shrink-0 text-right sm:hidden">
                        <p className="text-sm font-semibold text-white">{inr(current)}</p>
                        <p className={`text-xs font-medium ${gainDisplay.className}`}>
                          {gainDisplay.text}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${goalPct}%`, backgroundColor: color }}
                        />
                      </div>
                      <span className="shrink-0 text-[11.5px] text-zinc-400 sm:text-xs">
                        {hasTarget
                          ? `${goalPct}% · ${f.goal.name} (${lakh(f.goal.target)})`
                          : "No linked goal"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pl-4 sm:justify-end sm:pl-0">
                  <MiniSpark data={sparkData} color={color} id={`spark-${i}`} />

                  <div className="hidden w-24 shrink-0 text-right sm:block">
                    <p className="text-sm font-semibold text-white">{inr(current)}</p>
                    <p className={`text-xs font-medium ${gainDisplay.className}`}>
                      {gainDisplay.text}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onPause(f)}
                      aria-label={`Pause SIP for ${f.name}`}
                      className="pill-glass inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-rose-300 hover:border-rose-400/40 hover:text-rose-200 sm:h-9 sm:px-3.5"
                    >
                      <PauseCircle size={15} />
                      <span>Pause</span>
                    </button>
                    {f.source === "personal" && onDeleteInvestment && (
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void onDeleteInvestment(f.id)}
                        aria-label={`Delete investment ${f.name}`}
                        className="rounded-full p-2 text-zinc-400 transition hover:bg-white/10 hover:text-rose-300 disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {isPersonal && goals.length > 0 && (
        <section aria-labelledby="personal-goals-title" className="glass-panel rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="personal-goals-title" className="text-sm font-semibold text-white">
                Financial Goals ({goals.length})
              </h2>
              <p className="text-xs text-zinc-400">
                Saved goals available when linking your personal investments
              </p>
            </div>
            {onAddGoal && (
              <button
                type="button"
                onClick={onAddGoal}
                className="pill-glass inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-white"
              >
                <FolderPlus size={13} /> New goal
              </button>
            )}
          </div>
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {summarizePortfolioGoals({
              goals: [...goals],
              investments: portfolioItems
                .filter((item) => item.source === "personal")
                .map((item) => ({
                  id: item.id,
                  userId: "",
                  goalId: item.goal.id,
                  fundName: item.name,
                  amfiCode: item.amfiCode,
                  category: item.category,
                  riskLevel: item.risk,
                  currentValue: item.currentValue,
                  investedAmount: item.investedAmount,
                  monthlySip: item.monthlySip,
                  sipDay: item.sipDay,
                  createdAt: "",
                  updatedAt: "",
                })),
            }).map((summary) => {
              const { goal } = summary;
              const isDeleting = deletingGoalId === goal.id;
              return (
                <li
                  key={goal.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-white">{goal.name}</p>
                      <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-xs text-zinc-300">
                        {summary.linkedInvestmentCount}{" "}
                        {summary.linkedInvestmentCount === 1 ? "linked SIP" : "linked SIPs"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-300">
                      Target <b className="text-white">{inr(goal.targetCorpus)}</b>
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      Horizon: {formatDurationLabel(goal.durationMonths)}
                    </p>
                    {summary.linkedInvestmentCount > 0 ? (
                      <div className="mt-2.5 space-y-1.5 border-t border-white/10 pt-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-zinc-400">Combined value</span>
                          <b className="text-white">{inr(summary.combinedCurrentValue)}</b>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-zinc-400">Combined SIP</span>
                          <span className="font-semibold text-violet-300">
                            {inr(summary.combinedMonthlySip)}/mo
                          </span>
                        </div>
                        <div className="flex items-center gap-2 pt-0.5">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-400"
                              style={{ width: `${summary.progressPercentage}%` }}
                            />
                          </div>
                          <span className="shrink-0 text-xs font-medium text-zinc-300">
                            {summary.progressPercentage}%
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 border-t border-white/10 pt-2 text-xs text-zinc-400">
                        No investments linked yet
                      </p>
                    )}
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
