export type Fund = {
  name: string;
  code: number; // AMFI scheme code (for real NAV history)
  category: string;
  risk: string;
  current: string;
  invested: string;
  sip: string;
  returns: string;
  date: string;
  goal: { name: string; target: number };
};

export const FUNDS: Fund[] = [
  { name: "HDFC Top 100 Direct - Growth", code: 119018, category: "Large Cap · Equity", risk: "Moderate", current: "₹4,50,000", invested: "₹3,80,000", sip: "₹10,000", returns: "+18.4%", date: "5th", goal: { name: "Home down-payment", target: 2500000 } },
  { name: "Parag Parikh Flexi Cap Direct - Growth", code: 122639, category: "Flexi Cap · Equity", risk: "Moderately high", current: "₹3,12,500", invested: "₹2,50,000", sip: "₹7,500", returns: "+25.0%", date: "10th", goal: { name: "Child's education", target: 2000000 } },
  { name: "Axis Midcap Direct - Growth", code: 120505, category: "Mid Cap · Equity", risk: "High", current: "₹1,86,000", invested: "₹1,50,000", sip: "₹5,000", returns: "+24.0%", date: "15th", goal: { name: "Dream car", target: 900000 } },
  { name: "Mirae Asset ELSS Tax Saver - Growth", code: 135781, category: "ELSS · Tax Saving", risk: "Moderately high", current: "₹1,28,400", invested: "₹1,08,000", sip: "₹3,000", returns: "+18.9%", date: "20th", goal: { name: "Retirement top-up", target: 1000000 } },
];

export const num = (v: string) => Number(v.replace(/[^0-9]/g, ""));
export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
export const lakh = (n: number) =>
  n >= 100000 ? `₹${(n / 100000).toFixed(n >= 1000000 ? 1 : 2).replace(/\.?0+$/, "")}L` : inr(n);
