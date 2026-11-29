"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DetectionResult, Explanation, SkuResult } from "@/lib/types";
import { CAUSE_LABEL, inr, pct, shortTime } from "@/lib/format";
import { GapChart } from "./GapChart";
import { ChatBox } from "./ChatBox";

type AiState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; byKey: Record<string, Explanation> }
  | { status: "error"; message: string; code?: string };

function chatContextFrom(r: DetectionResult) {
  // Keep the payload small: summary + flags in full + compact rows for everything else.
  return {
    asOf: r.asOf,
    stores: r.stores,
    skusMonitored: r.skusMonitored,
    thresholds: r.thresholds,
    flags: r.flags,
    all: r.all,
  };
}

export function Dashboard() {
  const [result, setResult] = useState<DetectionResult | null>(null);
  const [loading, setLoading] = useState<null | "demo" | "csv">(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [ai, setAi] = useState<AiState>({ status: "idle" });
  const [health, setHealth] = useState<{ ai: boolean; model: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth({ ai: false, model: "" }));
  }, []);

  const explain = useCallback(async (r: DetectionResult) => {
    if (!r.flags.length) return setAi({ status: "ready", byKey: {} });
    setAi({ status: "loading" });
    try {
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flags: r.flags }),
      });
      const j = await res.json();
      if (!res.ok) return setAi({ status: "error", message: j.error ?? "AI request failed", code: j.code });
      const byKey: Record<string, Explanation> = {};
      for (const e of j.explanations as Explanation[]) byKey[e.key] = e;
      setAi({ status: "ready", byKey });
    } catch {
      setAi({ status: "error", message: "Couldn't reach the AI service." });
    }
  }, []);

  const run = useCallback(
    async (payload: { source: "demo"; seed?: number } | { source: "csv"; csv: string }) => {
      setLoading(payload.source);
      setError(null);
      setWarnings([]);
      try {
        const res = await fetch("/api/detect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error + (j.details ? ` — ${j.details.join("; ")}` : ""));
        const r: DetectionResult = j.result;
        setResult(r);
        setWarnings(j.warnings ?? []);
        setDone({});
        setSelected(r.flags[0]?.key ?? r.all[0]?.key ?? null);
        void explain(r);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(null);
      }
    },
    [explain],
  );

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const csv = await f.text();
    if (fileRef.current) fileRef.current.value = "";
    void run({ source: "csv", csv });
  };

  const selectedSku = useMemo(() => result?.all.find((s) => s.key === selected) ?? null, [result, selected]);
  const totalRisk = result ? result.flags.reduce((s, f) => s + f.revenueAtRiskPerDay, 0) : 0;
  const openFlags = result ? result.flags.filter((f) => !done[f.key]) : [];
  const chatContext = useMemo(() => (result ? chatContextFrom(result) : null), [result]);

  return (
    <div className="min-h-screen bg-stone-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-slate-900 text-sm font-bold text-white">A24</div>
            <div>
              <h1 className="text-lg font-semibold leading-tight">Shelf-Gap Detector</h1>
              <p className="text-xs text-slate-500">Arima-24 · phantom inventory from POS sales patterns</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => run({ source: "demo", seed: Math.floor(Math.random() * 100000) })}
              disabled={loading !== null}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
            >
              {loading === "demo" ? "Generating…" : result ? "Regenerate demo data" : "Generate demo data"}
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={loading !== null}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
            >
              {loading === "csv" ? "Analysing…" : "Upload CSV"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {health && !health.ai && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <strong className="font-semibold">AI features are off.</strong> No <code className="font-mono text-xs">AI_GATEWAY_API_KEY</code>{" "}
            is configured, so explanations and chat are disabled. Detection is deterministic and works fully.
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}
        {warnings.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            Skipped some rows: {warnings.join("; ")}
          </div>
        )}

        {!result ? (
          <EmptyState onDemo={() => run({ source: "demo", seed: 2 })} loading={loading !== null} />
        ) : (
          <>
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label="SKUs monitored" value={String(result.skusMonitored)} sub={`${result.stores.length} stores · ${result.hoursOfHistory}h history`} />
              <Kpi
                label="Phantom stock-outs"
                value={String(result.flags.length)}
                sub={result.flags.length ? `${openFlags.length} open` : "None detected"}
                tone={result.flags.length ? "alert" : "ok"}
              />
              <Kpi label="Revenue at risk / day" value={inr(totalRisk)} sub={`${inr(totalRisk / 24)} every hour`} tone={totalRisk ? "alert" : "ok"} />
              <Kpi label="Data as of" value={shortTime(result.asOf)} sub={`${result.rowsAnalysed.toLocaleString("en-IN")} POS rows · ${result.source}`} />
            </section>

            <div className="grid gap-6 lg:grid-cols-5">
              <section className="lg:col-span-3">
                <div className="mb-3 flex items-baseline justify-between">
                  <h2 className="text-base font-semibold">Restock tasks</h2>
                  <span className="text-xs text-slate-500">ranked by revenue at risk</span>
                </div>
                {ai.status === "error" && (
                  <div className="mb-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                    AI explanations unavailable: {ai.message}{" "}
                    {ai.code !== "no_key" && (
                      <button type="button" className="font-medium text-slate-900 underline" onClick={() => explain(result)}>
                        Retry
                      </button>
                    )}
                  </div>
                )}
                {result.flags.length === 0 ? (
                  <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
                    No phantom stock-outs. Every SKU with system stock has sold within its expected range.
                  </div>
                ) : (
                  <ol className="space-y-3">
                    {result.flags.map((f, i) => (
                      <TaskCard
                        key={f.key}
                        rank={i + 1}
                        f={f}
                        ai={ai}
                        active={selected === f.key}
                        done={!!done[f.key]}
                        onSelect={() => setSelected(f.key)}
                        onToggleDone={() => setDone((d) => ({ ...d, [f.key]: !d[f.key] }))}
                      />
                    ))}
                  </ol>
                )}
              </section>

              <div className="space-y-6 lg:col-span-2">
                <section className="rounded-xl border border-slate-200 bg-white p-4">
                  <label className="mb-3 block text-xs font-medium text-slate-500">
                    Chart a SKU
                    <select
                      value={selected ?? ""}
                      onChange={(e) => setSelected(e.target.value)}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900"
                    >
                      {result.stores.map((store) => (
                        <optgroup key={store} label={store}>
                          {result.all
                            .filter((s) => s.store === store)
                            .map((s) => (
                              <option key={s.key} value={s.key}>
                                {s.flagged ? "⚠ " : ""}
                                {s.name}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  {selectedSku && result.series[selectedSku.key] && (
                    <GapChart sku={selectedSku} series={result.series[selectedSku.key]} />
                  )}
                </section>

                <section className="rounded-xl border border-slate-200 bg-white p-4">
                  <ChatBox context={chatContext} aiReady={health?.ai ?? false} resetKey={result.generatedAt} />
                </section>
              </div>
            </div>

            <Method />
          </>
        )}
      </main>
    </div>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "alert" | "ok" }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
        {tone && <span className={`inline-block h-2 w-2 rounded-full ${tone === "alert" ? "bg-red-500" : "bg-emerald-500"}`} aria-hidden />}
        {label}
      </div>
      <div className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-slate-900 sm:text-2xl">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function TaskCard({
  rank,
  f,
  ai,
  active,
  done,
  onSelect,
  onToggleDone,
}: {
  rank: number;
  f: SkuResult;
  ai: AiState;
  active: boolean;
  done: boolean;
  onSelect: () => void;
  onToggleDone: () => void;
}) {
  const ex = ai.status === "ready" ? ai.byKey[f.key] : undefined;
  return (
    <li
      className={`rounded-xl border bg-white p-4 transition ${active ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-200 hover:border-slate-300"} ${done ? "opacity-60" : ""}`}
    >
      <div className="flex items-start gap-3">
        <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">{rank}</div>
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onSelect} className="block w-full text-left">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 className={`font-semibold text-slate-900 ${done ? "line-through" : ""}`}>{f.name}</h3>
              <div className="text-right">
                <span className="text-base font-semibold tabular-nums text-red-700">{inr(f.revenueAtRiskPerDay)}</span>
                <span className="text-xs text-slate-500"> /day at risk</span>
              </div>
            </div>
            <div className="text-xs text-slate-500">
              {f.store} · {f.sku} · {inr(f.revenueAtRiskPerHour)}/hr
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              <Chip>No sale {f.zeroStreakHours}h</Chip>
              <Chip>System: {f.systemStock} on hand</Chip>
              <Chip>~{f.expectedUnitsInStreak.toFixed(0)} units expected</Chip>
              <Chip strong>Confidence {pct(f.confidence)}</Chip>
            </div>
          </button>

          <div className="mt-3 border-t border-slate-100 pt-3 text-sm">
            {ai.status === "loading" && (
              <div className="space-y-2" aria-label="Loading AI explanation">
                <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
              </div>
            )}
            {ex && (
              <div className="space-y-2">
                <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200">
                  Likely cause: {CAUSE_LABEL[ex.likelyCause] ?? ex.likelyCause}
                </span>
                <p className="text-slate-700">{ex.explanation}</p>
                <p className="flex gap-2 rounded-lg bg-slate-50 p-2 text-slate-900">
                  <span aria-hidden>→</span>
                  <span>
                    <span className="font-medium">Associate action: </span>
                    {ex.action}
                  </span>
                </p>
              </div>
            )}
            {(ai.status === "error" || ai.status === "idle" || (ai.status === "ready" && !ex)) && (
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-slate-600">
                {f.signals.slice(0, 3).map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            )}
          </div>

          <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={done} onChange={onToggleDone} className="h-4 w-4 rounded border-slate-300" />
            Mark shelf checked / restocked
          </label>
        </div>
      </div>
    </li>
  );
}

function Chip({ children, strong }: { children: React.ReactNode; strong?: boolean }) {
  return (
    <span className={`rounded-md px-2 py-0.5 ${strong ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>{children}</span>
  );
}

function EmptyState({ onDemo, loading }: { onDemo: () => void; loading: boolean }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10">
      <div className="max-w-2xl">
        <h2 className="text-2xl font-semibold tracking-tight">Find empty shelves your system thinks are full.</h2>
        <p className="mt-2 text-slate-600">
          When a fast-moving SKU stops selling but the inventory system still shows stock, the shelf is usually empty —
          stuck in the backroom, misplaced, stolen, or never there. This tool learns each SKU&apos;s normal hourly sales
          and flags silences that are statistically implausible.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onDemo}
            disabled={loading}
            className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {loading ? "Generating…" : "Generate demo data"}
          </button>
          <a
            href="/api/sample-csv"
            className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            Download sample CSV
          </a>
        </div>
        <p className="mt-6 text-xs text-slate-500">
          CSV columns: <code className="font-mono">store, sku, name, timestamp, units_sold, system_stock, unit_price</code> — one
          row per store × SKU × hour, ideally 7 days. Timestamps in store-local time (ISO 8601).
        </p>
      </div>
    </section>
  );
}

function Method() {
  return (
    <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
      <summary className="cursor-pointer font-medium text-slate-900">How detection works</summary>
      <ol className="mt-3 list-decimal space-y-1 pl-5">
        <li>For each store × SKU, find the current run of consecutive hours with zero sales.</li>
        <li>
          Learn the SKU&apos;s normal sales rate for each hour of the day from the history before that run (hours where the
          system itself showed zero stock are ignored).
        </li>
        <li>
          Sum the expected units over the silent hours (λ). Under a Poisson model, the chance of selling nothing is
          e<sup>−λ</sup>.
        </li>
        <li>
          Flag when that probability is below 1% <em>and</em> the system still shows stock. Confidence = 1 − p. Revenue at
          risk = normal rate × unit price.
        </li>
        <li>Detection is fully deterministic. AI only explains flags and answers questions about them.</li>
      </ol>
    </details>
  );
}
