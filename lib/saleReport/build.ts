import { addDays, datesBetween, SalesDay, SalesSeries, spanDays, WishlistSeries } from "./data";

/** Steam's smallest discount; anything lower is a coupon or rounding. */
const MIN_DISCOUNT = 10;
/**
 * Share of a day's copies sold at a discount for the day to count as on sale. Well under half,
 * because discounts change at 10am Pacific and the first and last days mix both prices.
 */
const MIN_SHARE = 1 / 3;
/** Fewer discounted copies than this is more likely a coupon than a sale. */
const MIN_UNITS = 3;
/** Days without a single copy sold that may sit inside one sale of a slow-selling game. */
const MAX_QUIET_GAP = 7;
/** A comparison covers at least a full week, since weekends sell differently. */
const MIN_BEFORE_DAYS = 7;
const MAX_BEFORE_DAYS = 28;

export type NoComparison = "data-starts" | "launch" | "previous-sale";

export interface SaleReport {
  start: string;
  end: string;
  days: number;
  discountPct: number;
  /** The data stops during this sale, so it may still be running. */
  ongoing: boolean;
  /** The data starts during this sale, so its real start is unknown. */
  startUnknown: boolean;
  /** Net revenue in USD cents per day. */
  revenuePerDay: number;
  /** Same, for the full-price days just before. Null when `noComparison` says why. */
  revenuePerDayBefore: number | null;
  revenueChangePct: number | null;
  noComparison: NoComparison | null;
  /** Full-price days compared against; 0 if none. */
  beforeDays: number;
  /** Null when wishlist data does not cover the whole sale. */
  wishlist: {
    adds: number;
    deletes: number;
    purchases: number;
    net: number;
    /** Wishlists outstanding before and after. Null without the game's full wishlist history. */
    atStart: number | null;
    atEnd: number | null;
    /** Share of wishlists outstanding at the start that were bought during the sale, in %. */
    conversionPct: number | null;
    /** Same share at full price, scaled to the sale's number of days. */
    usualConversionPct: number | null;
  } | null;
}

export interface ReportCard {
  sales: SaleReport[];
  /** False when the running wishlist total cannot be worked out from this data. */
  hasWishlistTotal: boolean;
}

/** The game's own packages: its best seller and others that matter, so DLC can't pose as a sale. */
function mainPackages(days: SalesDay[], storePackages: number[]): string[] {
  const totals = new Map<string, number>();
  for (const day of days) {
    for (const [id, byPct] of Object.entries(day.packs)) {
      const units = Object.values(byPct).reduce((a, b) => a + b, 0);
      totals.set(id, (totals.get(id) ?? 0) + units);
    }
  }
  const store = new Set(storePackages.map(String));
  const max = Math.max(0, ...totals.values());
  return [...totals]
    .filter(([id, units]) => store.has(id) || units >= max * 0.2)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
}

/** A day's discount and copies sold at it; pct 0 at full price; null if nothing was sold. */
function discountOf(day: SalesDay | undefined, packages: string[]): { pct: number; units: number } | null {
  const id = packages.find((p) => day?.packs[p]);
  if (!day || !id) return null;
  const entries = Object.entries(day.packs[id]).map(([pct, units]) => ({ pct: Number(pct), units }));
  const total = entries.reduce((s, e) => s + e.units, 0);
  const cut = entries.filter((e) => e.pct >= MIN_DISCOUNT);
  const units = cut.reduce((s, e) => s + e.units, 0);
  if (units < total * MIN_SHARE || units === 0) return { pct: 0, units: 0 };
  return { pct: cut.reduce((a, b) => (b.units > a.units ? b : a)).pct, units };
}

interface Run {
  start: string;
  end: string;
  pct: number;
  /** Copies sold at each discount; the most common one names the sale. */
  tally: Map<number, number>;
}

function findSales(sales: SalesSeries, storePackages: number[]): Run[] {
  const packages = mainPackages(Object.values(sales.days), storePackages);
  const missing = new Set(sales.missing);
  const runs: Run[] = [];
  let open: Run | null = null;
  for (const date of datesBetween(sales.from, sales.to)) {
    if (missing.has(date)) {
      open = null;
      continue;
    }
    const d = discountOf(sales.days[date], packages);
    if (!d) {
      if (open && spanDays(open.end, date) - 1 > MAX_QUIET_GAP) open = null;
      continue;
    }
    if (d.pct === 0) {
      open = null;
      continue;
    }
    // Price rounding in some currencies moves the computed discount by a point.
    if (!open || Math.abs(open.pct - d.pct) > 1) {
      open = { start: date, end: date, pct: d.pct, tally: new Map() };
      runs.push(open);
    }
    open.end = date;
    open.tally.set(d.pct, (open.tally.get(d.pct) ?? 0) + d.units);
    open.pct = [...open.tally].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  }
  return runs.filter((r) => [...r.tally.values()].reduce((a, b) => a + b, 0) >= MIN_UNITS);
}

/** Full-price days right before a sale, and why there are too few when there are. */
function daysBefore(run: Run, previous: Run | undefined, sales: SalesSeries, firstSale: string) {
  const want = Math.min(MAX_BEFORE_DAYS, Math.max(MIN_BEFORE_DAYS, spanDays(run.start, run.end)));
  const missing = new Set(sales.missing);
  const dates: string[] = [];
  let why: NoComparison = "data-starts";
  for (let d = addDays(run.start, -1); dates.length < want; d = addDays(d, -1)) {
    if (d < sales.from || missing.has(d)) break;
    if (d < firstSale) {
      why = "launch";
      break;
    }
    if (previous && d <= previous.end) {
      why = "previous-sale";
      break;
    }
    dates.push(d);
  }
  return dates.length >= MIN_BEFORE_DAYS ? { dates, why: null } : { dates: [], why };
}

/**
 * One report per past discount, newest first.
 *
 * `releaseDate` guards the wishlist total: Steam only reports daily changes, so the total is the
 * sum of all of them, and a history that starts after release gives a wrong one.
 */
export function buildReportCard(
  sales: SalesSeries,
  wishlist: WishlistSeries | null,
  { storePackages = [], releaseDate = null }: { storePackages?: number[]; releaseDate?: string | null } = {},
): ReportCard {
  const runs = findSales(sales, storePackages);
  const firstSale = Object.keys(sales.days).sort()[0] ?? sales.from;

  const wlMissing = new Set(wishlist?.missing);
  const covers = (dates: string[]) =>
    wishlist !== null &&
    dates.length > 0 &&
    dates.every((d) => d >= wishlist.from && d <= wishlist.to && !wlMissing.has(d));

  // Total at the end of each day.
  const totals = new Map<string, number>();
  let hasWishlistTotal = wishlist !== null && wishlist.missing.length === 0 && !(releaseDate && wishlist.from > releaseDate);
  if (wishlist && hasWishlistTotal) {
    let total = 0;
    for (const d of datesBetween(wishlist.from, wishlist.to)) {
      const w = wishlist.days[d];
      if (w) total += w.adds - w.deletes - w.purchases;
      if (total < 0) hasWishlistTotal = false; // impossible, so the history is incomplete
      totals.set(d, total);
    }
  }
  const totalBefore = (date: string) => (hasWishlistTotal ? (totals.get(addDays(date, -1)) ?? null) : null);

  const revenue = (dates: string[]) =>
    dates.reduce((s, d) => s + (sales.days[d]?.revenueCents ?? 0), 0) / dates.length;
  const sum = (dates: string[], k: "adds" | "deletes" | "purchases") =>
    dates.reduce((s, d) => s + (wishlist?.days[d]?.[k] ?? 0), 0);

  const reports = runs.map((run, i): SaleReport => {
    const dates = datesBetween(run.start, run.end);
    const startUnknown = run.start === sales.from || sales.missing.includes(addDays(run.start, -1));
    const before = startUnknown
      ? { dates: [], why: "data-starts" as const }
      : daysBefore(run, runs[i - 1], sales, firstSale);
    const perDay = revenue(dates);
    const perDayBefore = before.dates.length ? revenue(before.dates) : null;

    let wl: SaleReport["wishlist"] = null;
    if (covers(dates)) {
      const [adds, deletes, purchases] = [sum(dates, "adds"), sum(dates, "deletes"), sum(dates, "purchases")];
      const atStart = totalBefore(run.start);
      const beforeTotal = before.dates.length ? totalBefore(before.dates[before.dates.length - 1]) : null;
      wl = {
        adds,
        deletes,
        purchases,
        net: adds - deletes - purchases,
        atStart,
        atEnd: atStart === null ? null : atStart + adds - deletes - purchases,
        conversionPct: atStart && !startUnknown ? (purchases / atStart) * 100 : null,
        usualConversionPct:
          beforeTotal && covers(before.dates)
            ? ((sum(before.dates, "purchases") / before.dates.length) * dates.length * 100) / beforeTotal
            : null,
      };
    }

    return {
      start: run.start,
      end: run.end,
      days: dates.length,
      discountPct: run.pct,
      ongoing: run.end >= addDays(sales.to, -1), // the last day can still be filling in
      startUnknown,
      revenuePerDay: perDay,
      revenuePerDayBefore: perDayBefore,
      revenueChangePct: perDayBefore && perDayBefore > 0 ? (perDay / perDayBefore - 1) * 100 : null,
      noComparison: before.why,
      beforeDays: before.dates.length,
      wishlist: wl,
    };
  });
  return { sales: reports.reverse(), hasWishlistTotal };
}
