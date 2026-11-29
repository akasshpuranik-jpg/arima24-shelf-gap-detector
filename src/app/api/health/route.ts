import { connection } from "next/server";
import { AI_MODEL, aiConfigured } from "@/lib/ai";

export async function GET() {
  await connection(); // evaluate env at request time, not build time
  return Response.json({ ai: aiConfigured(), model: AI_MODEL });
}
