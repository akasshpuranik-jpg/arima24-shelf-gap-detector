import { generateText, Output } from "ai";
import { z } from "zod";
import { AI_MODEL, aiConfigured, aiErrorResponse, flagForPrompt, noKeyResponse } from "@/lib/ai";
import type { SkuResult } from "@/lib/types";

export const maxDuration = 60;

const schema = z.object({
  items: z.array(
    z.object({
      key: z.string().describe("The key of the flagged SKU, copied exactly"),
      explanation: z
        .string()
        .describe("1–2 plain sentences: what the data shows and why it suggests an empty shelf. Cite the numbers."),
      likelyCause: z.enum(["backroom", "misplaced", "shrinkage", "record_error"]),
      action: z.string().describe("One concrete instruction for a store associate, imperative, under 20 words."),
    }),
  ),
});

const SYSTEM = `You are a retail operations analyst for Arima-24, an Indian 24-hour convenience chain.
A deterministic Poisson model has flagged "phantom inventory": SKUs whose POS sales dropped to zero for long enough that it's statistically implausible, while the inventory system still shows stock on hand.

For each flagged SKU, choose the single most likely cause:
- backroom: stock arrived but was never put on the shelf (gap starts near the morning delivery, moderate on-hand quantity).
- misplaced: product is in the store but in the wrong aisle/bay or hidden behind other stock (short gaps, normal on-hand).
- shrinkage: stock was stolen, damaged or expired so the shelf is empty (small, high-value or easily pocketed items; fresh/perishable items for spoilage).
- record_error: the system count is wrong — the units never existed (on-hand looks high relative to sales, or the item sells steadily and should have run out).

Rules: ground every statement in the provided numbers and signals; do not invent facts. Keep explanations short and readable by a store manager. Actions must be something one associate can do in the next 15 minutes. Use ₹ for money. Return one item per flagged SKU, using its exact key.`;

export async function POST(req: Request) {
  if (!aiConfigured()) return noKeyResponse();

  let flags: SkuResult[];
  try {
    ({ flags } = await req.json());
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!Array.isArray(flags) || flags.length === 0) return Response.json({ explanations: [] });

  try {
    const { output } = await generateText({
      model: AI_MODEL,
      system: SYSTEM,
      output: Output.object({ schema }),
      prompt: `Flagged SKUs (JSON):\n${JSON.stringify(flags.slice(0, 20).map(flagForPrompt), null, 1)}`,
    });
    return Response.json({ explanations: output.items, model: AI_MODEL });
  } catch (err) {
    console.error("explain failed", err);
    return aiErrorResponse(err);
  }
}
