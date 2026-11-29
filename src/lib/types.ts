export type SalesRow = {
  store: string;
  sku: string;
  name: string;
  /** ISO-8601, local store time, e.g. 2026-11-29T14:00:00+05:30 */
  timestamp: string;
  units_sold: number;
  system_stock: number;
  unit_price: number;
};

export type SeriesPoint = {
  t: string; // timestamp
  label: string; // short label for the axis
  expected: number;
  actual: number;
  inGap: boolean;
};

export type SkuResult = {
  key: string; // store::sku
  store: string;
  sku: string;
  name: string;
  unitPrice: number;
  systemStock: number;
  dailyRate: number; // learned units/day
  zeroStreakHours: number;
  lastSaleAt: string | null;
  expectedUnitsInStreak: number; // Poisson lambda over the streak
  pValue: number; // P(0 sales over streak | normal rate)
  confidence: number; // 0..1
  revenueAtRiskPerHour: number;
  revenueAtRiskPerDay: number;
  revenueLostSoFar: number;
  flagged: boolean;
  signals: string[]; // deterministic facts for the associate / AI
};

export type DetectionResult = {
  generatedAt: string;
  asOf: string; // latest timestamp in the data
  source: "demo" | "csv";
  stores: string[];
  skusMonitored: number;
  rowsAnalysed: number;
  hoursOfHistory: number;
  flags: SkuResult[]; // flagged only, sorted by revenue at risk/day desc
  all: SkuResult[]; // every store-SKU pair, flags first
  series: Record<string, SeriesPoint[]>; // last 48h per key
  thresholds: { pValue: number };
};

export type Cause = "backroom" | "misplaced" | "shrinkage" | "record_error";

export type Explanation = {
  key: string;
  explanation: string;
  likelyCause: Cause;
  action: string;
};
