import type { SalesRow } from "./types";

// Seeded RNG so a given seed always produces the same dataset.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(lambda: number, rnd: () => number) {
  // Knuth — fine for the small hourly rates used here.
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rnd();
  } while (p > L);
  return k - 1;
}

// name, unit price (INR), typical units/day
const CATALOG: [string, number, number][] = [
  ["Toned Milk 500ml", 28, 120],
  ["Full Cream Milk 1L", 68, 60],
  ["White Bread 400g", 45, 55],
  ["Brown Bread 400g", 55, 25],
  ["Eggs (Tray of 6)", 48, 50],
  ["Eggs (Tray of 30)", 210, 12],
  ["Sona Masoori Rice 5kg", 420, 10],
  ["Basmati Rice 1kg", 160, 14],
  ["Whole Wheat Atta 5kg", 265, 14],
  ["Whole Wheat Atta 10kg", 495, 6],
  ["Sunflower Oil 1L", 155, 22],
  ["Mustard Oil 1L", 180, 9],
  ["Groundnut Oil 1L", 210, 8],
  ["Toor Dal 1kg", 165, 12],
  ["Moong Dal 1kg", 140, 8],
  ["Chana Dal 1kg", 105, 7],
  ["Sugar 1kg", 46, 26],
  ["Iodised Salt 1kg", 25, 16],
  ["Tea Powder 250g", 135, 15],
  ["Instant Coffee 50g", 175, 6],
  ["Curd 400g", 40, 40],
  ["Paneer 200g", 90, 18],
  ["Butter 100g", 58, 20],
  ["Ghee 500ml", 330, 5],
  ["Onions 1kg", 42, 35],
  ["Potatoes 1kg", 34, 32],
  ["Tomatoes 1kg", 38, 30],
  ["Bananas (Dozen)", 60, 22],
  ["Instant Noodles 70g", 14, 70],
  ["Glucose Biscuits 250g", 30, 38],
  ["Cream Biscuits 120g", 25, 28],
  ["Potato Chips 52g", 20, 45],
  ["Cola 750ml", 40, 30],
  ["Packaged Water 1L", 20, 65],
  ["Bath Soap 100g", 38, 14],
  ["Detergent Powder 1kg", 125, 9],
  ["Dishwash Bar 200g", 22, 13],
  ["Toothpaste 150g", 99, 10],
  ["Turmeric Powder 100g", 32, 6],
  ["Red Chilli Powder 100g", 40, 6],
];

const STORES = ["Arima-24 Indiranagar", "Arima-24 Kondapur"];

// Relative demand by hour of day for a 24-hour convenience store.
const HOUR_PROFILE = [
  0.15, 0.08, 0.05, 0.04, 0.05, 0.2, 0.7, 1.4, 1.9, 1.6, 1.2, 1.1, 1.3, 1.2,
  1.0, 1.0, 1.2, 1.6, 2.1, 2.3, 1.9, 1.3, 0.7, 0.35,
];
const PROFILE_SUM = HOUR_PROFILE.reduce((a, b) => a + b, 0);

const pad = (n: number) => String(n).padStart(2, "0");
function istString(d: Date) {
  // d holds IST wall-clock values in its UTC fields.
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:00:00+05:30`;
}

export function generateDemoData(seed = Date.now() % 100000): SalesRow[] {
  const rnd = mulberry32(seed);
  const HOURS = 7 * 24;

  // "Now" = the most recent full hour in IST.
  const nowIst = new Date(Date.now() + 5.5 * 3600_000);
  nowIst.setUTCMinutes(0, 0, 0);
  const start = new Date(nowIst.getTime() - (HOURS - 1) * 3600_000);

  // Pick 5 phantom stock-outs among fast-enough movers (>= 12/day) so the
  // signal is statistically clear, plus one true stock-out (system stock 0)
  // that must NOT be flagged.
  const pairs: { store: number; item: number }[] = [];
  STORES.forEach((_, s) =>
    CATALOG.forEach((c, i) => {
      if (c[2] >= 15) pairs.push({ store: s, item: i });
    }),
  );
  // Fisher–Yates (a random sort comparator is biased).
  const shuffled = [...pairs];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const phantoms = new Map<string, number>(); // key -> streak hours
  for (const p of shuffled.slice(0, 5)) {
    phantoms.set(`${p.store}:${p.item}`, 8 + Math.floor(rnd() * 11)); // 8–18h
  }
  const trueOut = shuffled[5];
  const trueOutKey = `${trueOut.store}:${trueOut.item}`;

  const rows: SalesRow[] = [];
  STORES.forEach((store, s) => {
    const storeFactor = s === 0 ? 1.1 : 0.9;
    CATALOG.forEach(([name, price, perDay], i) => {
      const key = `${s}:${i}`;
      const sku = `SKU-${String(1001 + i)}`;
      const streak = phantoms.get(key) ?? 0;
      const daily = perDay * storeFactor * (0.85 + rnd() * 0.3);
      const par = Math.ceil(daily * 1.6); // stock level restored each morning
      let stock = par;

      for (let h = 0; h < HOURS; h++) {
        const ts = new Date(start.getTime() + h * 3600_000);
        const hour = ts.getUTCHours();
        // Morning delivery at 06:00 tops stock back up to par.
        if (hour === 6) stock = Math.max(stock, par);

        const lambda = (daily * HOUR_PROFILE[hour]) / PROFILE_SUM;
        let sold = poisson(lambda, rnd);

        const hoursFromEnd = HOURS - 1 - h;
        if (streak && hoursFromEnd < streak) sold = 0; // shelf is empty, system thinks otherwise
        if (key === trueOutKey && hoursFromEnd < 10) {
          stock = 0; // genuine stock-out: system knows it's empty
          sold = 0;
        }
        sold = Math.min(sold, stock);
        stock -= sold;

        rows.push({
          store,
          sku,
          name,
          timestamp: istString(ts),
          units_sold: sold,
          system_stock: stock,
          unit_price: price,
        });
      }
    });
  });
  return rows;
}

export const CSV_COLUMNS = [
  "store",
  "sku",
  "name",
  "timestamp",
  "units_sold",
  "system_stock",
  "unit_price",
] as const;
