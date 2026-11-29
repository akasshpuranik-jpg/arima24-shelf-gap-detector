import type { DetectionResult, SalesRow, SeriesPoint, SkuResult } from "./types";

export const P_THRESHOLD = 0.01;
const SERIES_HOURS = 48;
const SMOOTHING = 2; // pseudo-observations pulling each hour-of-day rate toward the SKU's overall mean

/** Hour of day as written in the timestamp (store-local time). */
function hourOf(ts: string): number {
  const m = /T(\d{2})/.exec(ts);
  if (m) return Number(m[1]);
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? 0 : d.getHours();
}

function timeLabel(ts: string): string {
  const m = /(\d{4})-(\d{2})-(\d{2})[T ](\d{2})/.exec(ts);
  if (!m) return ts;
  return `${m[3]}/${m[2]} ${m[4]}:00`;
}

/**
 * Deterministic phantom-inventory detector.
 *
 * For each store × SKU:
 *  1. Find the trailing run of hours with zero sales (the "streak").
 *  2. Learn the normal sales rate per hour-of-day from history before the streak,
 *     ignoring hours where the system itself showed zero stock.
 *  3. λ = Σ expected units over the streak hours. Under a Poisson model,
 *     P(0 sales) = e^(−λ).
 *  4. Flag when p < 0.01 and system stock > 0 — the system says it's there,
 *     but customers can't have been finding it.
 */
export function detect(rows: SalesRow[], source: DetectionResult["source"]): DetectionResult {
  const groups = new Map<string, SalesRow[]>();
  for (const r of rows) {
    const key = `${r.store}::${r.sku}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(r);
  }

  let asOf = "";
  let maxLen = 0;
  const all: SkuResult[] = [];
  const series: Record<string, SeriesPoint[]> = {};

  for (const [key, g] of groups) {
    g.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
    maxLen = Math.max(maxLen, g.length);
    const last = g[g.length - 1];
    if (!asOf || Date.parse(last.timestamp) > Date.parse(asOf)) asOf = last.timestamp;

    // 1. trailing zero-sales streak
    let streak = 0;
    for (let i = g.length - 1; i >= 0 && g[i].units_sold === 0; i--) streak++;
    const streakStart = g.length - streak;

    // 2. hour-of-day rates from the baseline window
    const sum = new Array(24).fill(0);
    const cnt = new Array(24).fill(0);
    let totalUnits = 0;
    let totalHours = 0;
    for (let i = 0; i < streakStart; i++) {
      const r = g[i];
      const prevStock = i > 0 ? g[i - 1].system_stock : r.system_stock + r.units_sold;
      if (r.units_sold === 0 && prevStock <= 0) continue; // genuine stock-out hour: not evidence of low demand
      const h = hourOf(r.timestamp);
      sum[h] += r.units_sold;
      cnt[h] += 1;
      totalUnits += r.units_sold;
      totalHours += 1;
    }
    const mean = totalHours ? totalUnits / totalHours : 0;
    const rate = sum.map((s, h) => (s + SMOOTHING * mean) / (cnt[h] + SMOOTHING));
    const dailyRate = rate.reduce((a, b) => a + b, 0);

    // 3. Poisson probability of the observed silence
    let lambda = 0;
    for (let i = streakStart; i < g.length; i++) lambda += rate[hourOf(g[i].timestamp)];
    const pValue = streak > 0 ? Math.exp(-lambda) : 1;
    const flagged = streak > 0 && pValue < P_THRESHOLD && last.system_stock > 0;

    const price = last.unit_price;
    const lastSale = streakStart > 0 ? g[streakStart - 1].timestamp : null;

    const signals: string[] = [];
    if (streak > 0) {
      signals.push(
        `No sales for ${streak}h${lastSale ? ` (last sale ${timeLabel(lastSale)})` : ""}; ~${lambda.toFixed(1)} units would normally have sold.`,
      );
      signals.push(`Chance of this silence if the shelf were stocked: ${formatP(pValue)}.`);
      const cover = dailyRate > 0 ? last.system_stock / dailyRate : Infinity;
      signals.push(
        `System shows ${last.system_stock} units on hand (~${Number.isFinite(cover) ? cover.toFixed(1) : "∞"} days of cover).`,
      );
      const startHour = hourOf(g[streakStart].timestamp);
      if (startHour >= 6 && startHour <= 9)
        signals.push(`Gap began at ${String(startHour).padStart(2, "0")}:00, around the morning delivery/put-away window.`);
      if (Number.isFinite(cover) && cover > 3)
        signals.push("On-hand quantity is high relative to sales — the count itself may be wrong.");
      if (last.system_stock === 0) signals.push("System already shows zero stock — a genuine stock-out, not phantom.");
    }

    const result: SkuResult = {
      key,
      store: last.store,
      sku: last.sku,
      name: last.name,
      unitPrice: price,
      systemStock: last.system_stock,
      dailyRate,
      zeroStreakHours: streak,
      lastSaleAt: lastSale,
      expectedUnitsInStreak: lambda,
      pValue,
      confidence: 1 - pValue,
      revenueAtRiskPerHour: (dailyRate / 24) * price,
      revenueAtRiskPerDay: dailyRate * price,
      revenueLostSoFar: lambda * price,
      flagged,
      signals,
    };
    all.push(result);

    series[key] = g.slice(-SERIES_HOURS).map((r, idx, arr) => ({
      t: r.timestamp,
      label: timeLabel(r.timestamp),
      expected: Number(rate[hourOf(r.timestamp)].toFixed(2)),
      actual: r.units_sold,
      inGap: flagged && idx >= arr.length - streak,
    }));
  }

  // Store-level context: is the whole store quiet (e.g. a POS outage) or just this SKU?
  const flags = all.filter((r) => r.flagged).sort((a, b) => b.revenueAtRiskPerDay - a.revenueAtRiskPerDay);
  for (const f of flags) {
    const peers = all.filter((r) => r.store === f.store && r.key !== f.key);
    const selling = peers.filter((r) => r.zeroStreakHours < f.zeroStreakHours).length;
    f.signals.push(
      `${selling} of ${peers.length} other SKUs in this store sold during the same window — the store itself is trading.`,
    );
  }
  all.sort((a, b) => Number(b.flagged) - Number(a.flagged) || b.revenueAtRiskPerDay - a.revenueAtRiskPerDay);

  return {
    generatedAt: new Date().toISOString(),
    asOf,
    source,
    stores: [...new Set(all.map((r) => r.store))],
    skusMonitored: all.length,
    rowsAnalysed: rows.length,
    hoursOfHistory: maxLen,
    flags,
    all,
    series,
    thresholds: { pValue: P_THRESHOLD },
  };
}

export function formatP(p: number): string {
  if (p >= 0.01) return p.toFixed(2);
  if (p < 1e-9) return "< 1 in a billion";
  const oneIn = Math.round(1 / p);
  return `1 in ${oneIn.toLocaleString("en-IN")}`;
}

/** Validate & coerce parsed CSV records. Returns rows plus human-readable problems. */
export function coerceRows(records: Record<string, unknown>[]): { rows: SalesRow[]; errors: string[] } {
  const rows: SalesRow[] = [];
  const errors: string[] = [];
  records.forEach((rec, i) => {
    const r = Object.fromEntries(Object.entries(rec).map(([k, v]) => [k.trim().toLowerCase(), v]));
    const row: SalesRow = {
      store: String(r.store ?? "").trim(),
      sku: String(r.sku ?? "").trim(),
      name: String(r.name ?? r.sku ?? "").trim(),
      timestamp: String(r.timestamp ?? "").trim(),
      units_sold: Number(r.units_sold),
      system_stock: Number(r.system_stock),
      unit_price: Number(r.unit_price),
    };
    const bad =
      !row.store ||
      !row.sku ||
      Number.isNaN(Date.parse(row.timestamp)) ||
      !Number.isFinite(row.units_sold) ||
      !Number.isFinite(row.system_stock) ||
      !Number.isFinite(row.unit_price);
    if (bad) {
      if (errors.length < 5) errors.push(`Row ${i + 2}: missing or invalid value`);
      return;
    }
    rows.push(row);
  });
  return { rows, errors };
}
