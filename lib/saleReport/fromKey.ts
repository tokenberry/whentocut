import { cached } from "@/lib/steam/cache";
import { mapWithConcurrency, parseMoneyToCents, toGmtDate, toPacificDate } from "@/lib/steam/partnerApiClient";
import {
  DetailedSalesLine,
  fetchDetailedSales,
  fetchSalesDates,
  fetchWishlistReport,
  FETCH_CONCURRENCY,
  keyFingerprint,
  matchesApp,
  unitsOf,
} from "@/lib/steam/partnerClient";
import {
  addDays,
  addSale,
  datesBetween,
  discountFromPrices,
  isDate,
  SalesDay,
  SalesSeries,
  WishlistCounts,
  WishlistSeries,
} from "./data";

/**
 * Daily history from a developer's own Steamworks key. Server-side only.
 *
 * Steam answers one day per call, so the browser asks for the history in short stretches instead
 * of one request that would time out. Cache entries are scoped to the key, never to the appid alone.
 */

const TTL_MS = 6 * 60 * 60 * 1000;
/** Longest stretch one request may ask for. */
export const MAX_STRETCH_DAYS = 31;
/** Sales are read this far back. Wishlists need their whole history to give a total. */
const SALES_YEARS = 3;

export interface HistoryRange {
  salesFrom: string;
  wishlistFrom: string;
  to: string;
}

export interface HistoryStretch {
  sales: SalesSeries | null;
  wishlist: WishlistSeries | null;
  /** Some sales name no game and could not be matched to this one. */
  hasUnmatchedSales: boolean;
}

const salesDates = (key: string) =>
  cached(`partner:dates:${keyFingerprint(key)}`, TTL_MS, () => fetchSalesDates(key));

/** What this key can show for this app, or null if it has no data for it. */
export async function historyRange(key: string, appid: number, now = new Date()): Promise<HistoryRange | null> {
  // No dates at all means the key can't read sales. Showing that as zero revenue would be wrong.
  if (!(await salesDates(key)).size) return null;
  const yesterday = new Date(now.getTime() - 86_400_000);
  // The Pacific date is never ahead of the GMT one, so both reports have had time to fill.
  let to = toPacificDate(yesterday);
  // Steam can be late with a day, above all during big sales.
  for (let i = 0; i < 3; i++, to = addDays(to, -1)) {
    const report = await fetchWishlistReport(key, appid, to);
    if (!report.reported) continue;
    const threeYearsAgo = addDays(toGmtDate(now), -365 * SALES_YEARS);
    const wishlistFrom = isDate(report.firstDate) && report.firstDate <= to ? report.firstDate : threeYearsAgo;
    return { wishlistFrom, salesFrom: wishlistFrom > threeYearsAgo ? wishlistFrom : threeYearsAgo, to };
  }
  return null;
}

/** Discount on a direct store purchase, or null for keys, bundles, in-game items and free copies. */
function discountOfLine(line: DetailedSalesLine): number | null {
  if (line.bundleid && line.bundleid > 0) return null;
  if (line.line_item_type && line.line_item_type !== "Package") return null;
  if (line.package_sale_type && line.package_sale_type !== "Steam") return null;
  const fromPrices = discountFromPrices(Number(line.base_price), Number(line.sale_price));
  return fromPrices === null ? null : (line.total_discount_percentage ?? fromPrices);
}

export function fetchStretch(
  key: string,
  appid: number,
  packageIds: number[],
  ask: { from: string; to: string; withSales: boolean },
): Promise<HistoryStretch> {
  const { from, to, withSales } = ask;
  const owner = keyFingerprint(key);
  return cached(`partner:history:${owner}:${appid}:${from}:${to}:${withSales}`, TTL_MS, async () => {
    const dates = datesBetween(from, to);

    const reports = await mapWithConcurrency(dates, FETCH_CONCURRENCY, (d) => fetchWishlistReport(key, appid, d));
    const wishlistDays: Record<string, WishlistCounts> = {};
    for (const r of reports) {
      if (r.reported) wishlistDays[r.date] = { adds: r.adds, deletes: r.deletes, purchases: r.purchases };
    }
    const wishlist = { from, to, missing: reports.filter((r) => !r.reported).map((r) => r.date), days: wishlistDays };
    if (!withSales) return { sales: null, wishlist, hasUnmatchedSales: false };

    const active = await salesDates(key);
    const salesDays: Record<string, SalesDay> = {};
    let hasUnmatchedSales = false;
    // Dates Steam doesn't list had no sales on the whole account.
    const perDate = await mapWithConcurrency(
      dates.filter((d) => active.has(d)),
      FETCH_CONCURRENCY,
      async (d) => ({ d, lines: await fetchDetailedSales(key, d) }),
    );
    for (const { d, lines } of perDate) {
      for (const line of lines) {
        const match = matchesApp(line, appid, packageIds);
        const revenueCents = parseMoneyToCents(line.net_sales_usd);
        if (match === true) {
          addSale(salesDays, d, {
            revenueCents,
            packageId: String(line.packageid ?? 0),
            units: Number(line.gross_units_sold ?? unitsOf(line)) || 0,
            discountPct: discountOfLine(line),
          });
        } else if (match === "unknown" && revenueCents !== 0) hasUnmatchedSales = true;
      }
    }
    return { sales: { from, to, missing: [], days: salesDays }, wishlist, hasUnmatchedSales };
  });
}
