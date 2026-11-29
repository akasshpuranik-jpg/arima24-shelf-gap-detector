# Arima-24 Shelf-Gap Detector

Spots **phantom inventory** — the system shows stock, but the shelf is empty — from hourly POS sales patterns.

## How it works

1. **Data in** — click *Generate demo data* (2 stores × 40 essential SKUs, 7 days of hourly sales, with 4–6 injected phantom stock-outs) or upload a CSV:
   `store, sku, name, timestamp, units_sold, system_stock, unit_price` (one row per store × SKU × hour; ISO timestamps in store-local time). *Download sample CSV* on the start screen gives a ready-made file.
2. **Detection (deterministic, server-side, `src/lib/detect.ts`)** — for each store × SKU:
   - find the current run of zero-sales hours;
   - learn the normal sales rate for each hour of day from earlier history (ignoring hours when the system itself showed zero stock);
   - λ = expected units over the silent hours; P(0 sales) = e^(−λ) under Poisson;
   - **flag if p < 0.01 and system_stock > 0**. Confidence = 1 − p. Revenue at risk = rate × unit price (per hour and per day).
3. **Dashboard** — KPI tiles, a restock task list ranked by revenue at risk, and an expected-vs-actual chart with the gap shaded.
4. **AI layer** (Vercel AI SDK → AI Gateway) — `/api/explain` returns, per flag, a short explanation, a likely cause (backroom / misplaced / shrinkage / record error) and one associate action; `/api/chat` answers questions grounded only in the current results. The AI never decides what is flagged.

## Run locally

```bash
npm install
echo "AI_GATEWAY_API_KEY=your_key" > .env.local   # optional — the app works without it, minus AI
npm run dev
```

Optional `AI_MODEL` overrides the default `google/gemini-2.5-flash` (available on the AI Gateway free tier; set `AI_MODEL=anthropic/claude-sonnet-4.5` once the account has credits).

Without a key the app shows a notice, keeps detection fully working, and shows the deterministic signals instead of AI explanations.

## Stack

Next.js (App Router, TypeScript, Tailwind) · Vercel AI SDK + AI Gateway · Recharts · deployed on Vercel.
