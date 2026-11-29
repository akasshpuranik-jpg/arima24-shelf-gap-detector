import Papa from "papaparse";
import { generateDemoData } from "@/lib/demo";
import { coerceRows, detect } from "@/lib/detect";

const MAX_CSV_BYTES = 4_000_000;

export async function POST(req: Request) {
  let body: { source?: string; seed?: number; csv?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (body.source === "demo") {
    // Keep the demo within the spec'd 4–6 phantom stock-outs (natural noise occasionally adds one or two).
    let seed = Number.isFinite(body.seed) ? Number(body.seed) : Math.floor(Math.random() * 100000);
    let result = detect(generateDemoData(seed), "demo");
    for (let i = 0; i < 5 && (result.flags.length < 4 || result.flags.length > 6); i++) {
      seed += 7919;
      result = detect(generateDemoData(seed), "demo");
    }
    return Response.json({ result });
  }

  if (body.source === "csv") {
    const csv = body.csv ?? "";
    if (!csv.trim()) return Response.json({ error: "The CSV file is empty." }, { status: 400 });
    if (csv.length > MAX_CSV_BYTES)
      return Response.json({ error: "CSV is larger than 4 MB. Trim it to the last 7 days." }, { status: 413 });

    const parsed = Papa.parse<Record<string, unknown>>(csv, { header: true, skipEmptyLines: true });
    const fields = (parsed.meta.fields ?? []).map((f) => f.trim().toLowerCase());
    const required = ["store", "sku", "timestamp", "units_sold", "system_stock", "unit_price"];
    const missing = required.filter((c) => !fields.includes(c));
    if (missing.length)
      return Response.json({ error: `CSV is missing column(s): ${missing.join(", ")}` }, { status: 400 });

    const { rows, errors } = coerceRows(parsed.data);
    if (!rows.length) return Response.json({ error: "No valid rows found.", details: errors }, { status: 400 });
    return Response.json({ result: detect(rows, "csv"), warnings: errors });
  }

  return Response.json({ error: "source must be 'demo' or 'csv'" }, { status: 400 });
}
