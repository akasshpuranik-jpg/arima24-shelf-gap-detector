import { convertToModelMessages, createUIMessageStreamResponse, streamText, toUIMessageStream, type UIMessage } from "ai";
import { AI_MODEL, aiConfigured, aiErrorResponse, chatContext, noKeyResponse } from "@/lib/ai";
import type { DetectionResult } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!aiConfigured()) return noKeyResponse();

  let messages: UIMessage[];
  let context: DetectionResult | undefined;
  try {
    ({ messages, context } = await req.json());
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!context?.flags || !context.all) {
    return Response.json({ error: "Run a detection first (generate demo data or upload a CSV)." }, { status: 400 });
  }

  const system = `You are "Shelf Assistant" for Arima-24 store managers. Answer questions ONLY from the detection results below — they are the current output of a deterministic Poisson phantom-inventory model over hourly POS data.
- If the answer isn't in the data, say so plainly; never invent SKUs, numbers or causes.
- Be brief and practical: short paragraphs or bullet lists, numbers in ₹ where relevant.
- "Phantom inventory" = system shows stock but sales stopped, so the shelf is probably empty.
- When asked what to do first, prioritise by revenue at risk per day.

DETECTION RESULTS (JSON):
${JSON.stringify(chatContext(context)).slice(0, 60_000)}`;

  try {
    const result = streamText({
      model: AI_MODEL,
      system,
      messages: await convertToModelMessages(messages.slice(-12)),
    });
    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream: result.stream,
        onError: (err) => {
          console.error("chat stream failed", err);
          const msg = err instanceof Error ? err.message : String(err);
          if (/credit card/i.test(msg))
            return "AI Gateway needs a credit card on file before it serves requests. Add one in Vercel → AI Gateway to unlock the free credits.";
          return /auth|401|403|api key|unauthor/i.test(msg)
            ? "The AI Gateway rejected the API key. Check AI_GATEWAY_API_KEY."
            : "The AI service failed to answer. Please try again.";
        },
      }),
    });
  } catch (err) {
    console.error("chat failed", err);
    return aiErrorResponse(err);
  }
}
