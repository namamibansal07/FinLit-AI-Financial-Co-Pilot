import { PauseCircle, Sparkles, TrendingUp } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, Tooltip, XAxis, YAxis } from "recharts";
import { ClientChart } from "@/components/ClientChart";
import { FUNDS, type Fund, inr, lakh, num } from "@/lib/funds";
import { DARK_BAR_TOOLTIP_CURSOR, DARK_TOOLTIP_STYLE, formatCompactInr } from "@/lib/sip-charts";

const FUND_COLORS = ["#a78bfa", "#34d399", "#38bdf8", "#fbbf24"];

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

export function Dashboard({ onPause }: { onPause: (fund: Fund) => void }) {
  const totalCurrent = FUNDS.reduce((t, f) => t + num(f.current), 0);
  const totalInvested = FUNDS.reduce((t, f) => t + num(f.invested), 0);
  const totalSip = FUNDS.reduce((t, f) => t + num(f.sip), 0);
  const totalGain = totalCurrent - totalInvested;
  const returnPct = ((totalGain / totalInvested) * 100).toFixed(1);

  const pieData = FUNDS.map((f, i) => ({
    name: f.name.replace(" Direct - Growth", "").replace(" - Growth", ""),
    value: num(f.current),
    share: Math.round((num(f.current) / totalCurrent) * 100),
    color: FUND_COLORS[i] ?? "#a78bfa",
  }));

  const barData = FUNDS.map((f) => {
    const invested = num(f.invested);
    const current = num(f.current);
    return {
      name: f.name.split(" ").slice(0, 2).join(" "),
      invested,
      gain: Math.max(0, current - invested),
    };
  });

  return (
    <div className="finlit-enter space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-violet-300">
            <Sparkles size={13} /> AI Decision Companion · {FUNDS.length} active SIPs
          </span>
          <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-white sm:text-4xl">
            My Investments
          </h1>
          <p className="mt-1 text-xs font-light text-zinc-300 sm:text-sm">
            Track portfolio growth, goal progress, and simulate any SIP change before pausing.
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="glass-panel rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-zinc-400 sm:text-xs">Portfolio value</p>
          <p className="mt-1.5 whitespace-nowrap text-lg font-bold text-white sm:text-xl md:text-2xl">
            {inr(totalCurrent)}
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 sm:text-xs">
            <TrendingUp size={12} /> +{returnPct}% overall
          </p>
        </div>
        <div className="glass-panel rounded-2xl p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-zinc-400 sm:text-xs">Total gain</p>
          <p className="mt-1.5 whitespace-nowrap text-lg font-bold text-emerald-400 sm:text-xl md:text-2xl">
            +{inr(totalGain)}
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
          <p className="mt-1 text-[11px] text-zinc-400 sm:text-xs">Across {FUNDS.length} funds</p>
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
            <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">
              +{returnPct}%
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
            <div className="relative h-44 w-full">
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
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => inr(Number(val))} {...DARK_TOOLTIP_STYLE} />
                </PieChart>
              </ClientChart>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-zinc-400">Total</p>
                  <p className="text-sm font-bold text-white">{lakh(totalCurrent)}</p>
                </div>
              </div>
            </div>
            <div className="space-y-2.5 text-xs">
              {pieData.map((item) => (
                <div key={item.name} className="flex items-center justify-between gap-2">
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
            <div className="flex items-center gap-3 text-[11px] text-zinc-300">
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
                  tick={{ fill: "#a1a1aa", fontSize: 11 }}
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
          {FUNDS.map((f, i) => {
            const current = num(f.current);
            const invested = num(f.invested);
            const gain = current - invested;
            const goalPct = Math.min(100, Math.round((current / f.goal.target) * 100));
            const color = FUND_COLORS[i] ?? "#a78bfa";

            return (
              <div
                key={f.name}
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
                          <span className="hidden rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300 md:inline-block">
                            {f.risk}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-zinc-400">
                          {f.category} · {f.sip}/mo · {f.date}
                        </p>
                      </div>
                      <div className="shrink-0 text-right sm:hidden">
                        <p className="text-sm font-semibold text-white">{inr(current)}</p>
                        <p className="text-xs font-medium text-emerald-400">+{inr(gain)}</p>
                      </div>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${goalPct}%`, backgroundColor: color }}
                        />
                      </div>
                      <span className="shrink-0 text-[10px] text-zinc-400">
                        {goalPct}% · {f.goal.name} ({lakh(f.goal.target)})
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pl-4 sm:justify-end sm:pl-0">
                  <MiniSpark data={SPARKS[i]!} color={color} id={`spark-${i}`} />

                  <div className="hidden w-24 shrink-0 text-right sm:block">
                    <p className="text-sm font-semibold text-white">{inr(current)}</p>
                    <p className="text-xs font-medium text-emerald-400">+{inr(gain)}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onPause(f)}
                    aria-label={`Pause SIP for ${f.name}`}
                    className="pill-glass inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-medium text-rose-300 hover:border-rose-400/40 hover:text-rose-200 sm:h-9 sm:px-3.5"
                  >
                    <PauseCircle size={15} />
                    <span>Pause</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
