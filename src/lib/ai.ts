import type { DetectionResult, SkuResult } from "./types";

export const AI_MODEL = process.env.AI_MODEL || "anthropic/claude-sonnet-4.5";

/** AI Gateway auth: an API key, or the OIDC token Vercel injects on deployments. */
export function aiConfigured(): boolean {
  return Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN);
}

export function noKeyResponse() {
  return Response.json(
    {
      error: "AI is not configured. Set AI_GATEWAY_API_KEY to enable explanations and chat. Detection still works without it.",
      code: "no_key",
    },
    { status: 503 },
  );
}

export function aiErrorResponse(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  if (/free tier|top-up|credits/i.test(message))
    return Response.json(
      { error: `Your AI Gateway plan can't use ${AI_MODEL}. Add credits in Vercel → AI Gateway, or set AI_MODEL to a model your plan includes.`, code: "billing" },
      { status: 402 },
    );
  if (/credit card/i.test(message))
    return Response.json(
      {
        error: "AI Gateway needs a credit card on file before it serves requests. Add one in Vercel → AI Gateway to unlock the free credits.",
        code: "billing",
      },
      { status: 402 },
    );
  const auth = /auth|401|403|api key|unauthor/i.test(message);
  return Response.json(
    {
      error: auth
        ? "The AI Gateway rejected the API key. Check AI_GATEWAY_API_KEY."
        : `The AI service failed: ${message.slice(0, 200)}`,
      code: auth ? "bad_key" : "ai_error",
    },
    { status: 502 },
  );
}

const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Compact, model-friendly view of a flagged SKU. */
export function flagForPrompt(f: SkuResult) {
  return {
    key: f.key,
    store: f.store,
    sku: f.sku,
    name: f.name,
    hours_without_sale: f.zeroStreakHours,
    last_sale_at: f.lastSaleAt,
    expected_units_in_gap: Number(f.expectedUnitsInStreak.toFixed(1)),
    p_value: Number(f.pValue.toPrecision(2)),
    confidence_pct: Number((f.confidence * 100).toFixed(2)),
    system_stock: f.systemStock,
    normal_units_per_day: Number(f.dailyRate.toFixed(1)),
    revenue_at_risk_per_hour: inr(f.revenueAtRiskPerHour),
    revenue_at_risk_per_day: inr(f.revenueAtRiskPerDay),
    revenue_lost_so_far: inr(f.revenueLostSoFar),
    signals: f.signals,
  };
}

/** Grounding context for the chat: summary + every flag + a compact table of all SKUs. */
export function chatContext(r: Pick<DetectionResult, "asOf" | "stores" | "skusMonitored" | "flags" | "all" | "thresholds">) {
  return {
    as_of: r.asOf,
    stores: r.stores,
    skus_monitored: r.skusMonitored,
    flag_rule: `Flag when P(zero sales over the streak | normal hourly rate, Poisson) < ${r.thresholds.pValue} AND system_stock > 0`,
    total_revenue_at_risk_per_day: inr(r.flags.reduce((s, f) => s + f.revenueAtRiskPerDay, 0)),
    flags: r.flags.map(flagForPrompt),
    all_skus: r.all.map((s) => ({
      store: s.store,
      name: s.name,
      sku: s.sku,
      flagged: s.flagged,
      hours_without_sale: s.zeroStreakHours,
      system_stock: s.systemStock,
      units_per_day: Number(s.dailyRate.toFixed(1)),
      price: s.unitPrice,
      p_value: Number(s.pValue.toPrecision(2)),
    })),
  };
}
