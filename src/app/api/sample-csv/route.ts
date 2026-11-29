import Papa from "papaparse";
import { CSV_COLUMNS, generateDemoData } from "@/lib/demo";

export async function GET(req: Request) {
  const seed = Number(new URL(req.url).searchParams.get("seed") ?? "2");
  const csv = Papa.unparse(generateDemoData(Number.isFinite(seed) ? seed : 7), {
    columns: [...CSV_COLUMNS],
  });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="arima24-sample-pos.csv"',
    },
  });
}
