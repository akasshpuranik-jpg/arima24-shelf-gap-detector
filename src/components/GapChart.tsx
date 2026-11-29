"use client";

import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SeriesPoint, SkuResult } from "@/lib/types";
import { inr, pct } from "@/lib/format";

const ACTUAL = "#2a78d6";
const EXPECTED = "#52514e";
const GAP = "#e34948";

type TooltipProps = { active?: boolean; payload?: { payload: SeriesPoint }[] };

function ChartTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium text-slate-900">{p.label}</div>
      <div className="flex items-center gap-2 text-slate-600">
        <span className="inline-block h-2 w-2 rounded-sm" style={{ background: ACTUAL }} />
        Actual sold: <span className="font-medium text-slate-900">{p.actual}</span>
      </div>
      <div className="flex items-center gap-2 text-slate-600">
        <span className="inline-block h-0.5 w-3" style={{ background: EXPECTED }} />
        Expected: <span className="font-medium text-slate-900">{p.expected.toFixed(1)}</span>
      </div>
      {p.inGap && <div className="mt-1 font-medium text-red-700">In shelf gap</div>}
    </div>
  );
}

export function GapChart({ sku, series }: { sku: SkuResult; series: SeriesPoint[] }) {
  const gap = series.filter((p) => p.inGap);
    const expectedTotal = gap.reduce((s, p) => s + p.expected, 0);
  const yMax = Math.max(1, ...series.map((p) => Math.max(p.actual, p.expected)));
  // Shaded band behind the silent hours (an Area series is robust on a category axis).
  const data = series.map((p) => ({ ...p, gap: p.inGap ? Math.ceil(yMax) : null }));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            {sku.name} <span className="font-normal text-slate-500">· {sku.store}</span>
          </h3>
          <p className="text-sm text-slate-500">Hourly units sold, last {series.length} hours — expected vs actual</p>
        </div>
        {sku.flagged ? (
          <span className="rounded-full bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 ring-1 ring-red-200">
            Gap: ~{expectedTotal.toFixed(0)} units missed · {inr(sku.revenueLostSoFar)} lost
          </span>
        ) : (
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
            Selling normally
          </span>
        )}
      </div>
      <div className="h-64 w-full sm:h-72" role="img" aria-label={`Expected versus actual hourly sales for ${sku.name}`}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }} barCategoryGap={2}>
            <CartesianGrid vertical={false} stroke="#e7e5e4" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "#78716c" }}
              tickLine={false}
              axisLine={{ stroke: "#d6d3d1" }}
              interval={11}
              tickFormatter={(v: string) => v.replace(/^(\d+)\/\d+ /, "$1 · ")}
            />
            <YAxis tick={{ fontSize: 11, fill: "#78716c" }} tickLine={false} axisLine={false} allowDecimals={false} />
            <Area
              dataKey="gap"
              name="Shelf gap"
              type="step"
              fill={GAP}
              fillOpacity={0.1}
              stroke="none"
              connectNulls={false}
              isAnimationActive={false}
              tooltipType="none"
              legendType="square"
              activeDot={false}
            />
            <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(120,113,108,0.08)" }} />
            <Legend
              verticalAlign="top"
              align="right"
              height={28}
              iconSize={10}
              wrapperStyle={{ fontSize: 12, color: "#52514e" }}
            />
            <Bar dataKey="actual" name="Actual sold" fill={ACTUAL} radius={[3, 3, 0, 0]} maxBarSize={14} />
            <Line
              dataKey="expected"
              name="Expected (learned rate)"
              type="monotone"
              stroke={EXPECTED}
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
              activeDot={{ r: 4 }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {sku.flagged
          ? `Zero sales for ${sku.zeroStreakHours}h while the system shows ${sku.systemStock} on hand. Probability if stocked: ${sku.pValue.toExponential(1)} (confidence ${pct(sku.confidence)}).`
          : `Normal rate ≈ ${sku.dailyRate.toFixed(1)} units/day. System shows ${sku.systemStock} on hand.`}
      </p>
    </div>
  );
}
