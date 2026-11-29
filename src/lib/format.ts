export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function pct(conf: number) {
  if (conf >= 0.9999) return "99.99%+";
  return `${(conf * 100).toFixed(conf >= 0.99 ? 2 : 1)}%`;
}

export function shortTime(ts: string | null) {
  if (!ts) return "—";
  const m = /(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(ts);
  if (!m) return ts;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${Number(m[3])} ${months[Number(m[2]) - 1]}, ${m[4]}:${m[5]}`;
}

export const CAUSE_LABEL: Record<string, string> = {
  backroom: "Stuck in backroom",
  misplaced: "Misplaced on floor",
  shrinkage: "Shrinkage / damage",
  record_error: "Inventory record error",
};
