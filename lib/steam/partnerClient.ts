import { createHash } from "node:crypto";
import { cached } from "./cache";
import {
  partnerGet,
  toPacificDate,
  toGmtDate,
  normalizeSlashDate,
  parseMoneyToCents,
  mapWithConcurrency,
} from "./partnerApiClient";

/** How many partner calls to run at once when fetching trailing windows. */
export const FETCH_CONCURRENCY = 6;

/**
 * Steamworks PARTNER Web API — the owner's PRIVATE data (sales, revenue, wishlists).
 * Thin endpoint wrappers + an aggregator the recommendation pipeline consumes.
 *
 * Endpoints (host partner.steam-api.com, key as ?key=, server-side only):
 *   IPartnerFinancialsService/GetDetailedSales/v001       — sales for a date (Pacific TZ)
 *   IPartnerFinancialsService/GetAppWishlistReporting/v001— wishlist deltas for a date (GMT)
 *   IPartnerFinancialsService/GetChangedDatesForPartner/v001 — dates with changes; validates a key
 *
 * All three need a key from a Financial API Group, which covers every app on the account:
 *   https://partner.steamgames.com/doc/webapi/IPartnerFinancialsService
 */

export interface PartnerCredentials {
  /** Steamworks financial Web API key. Server-side only. */
  webApiKey: string;
}

export interface PartnerStats {
  appid: number;
  connected: boolean;
  /**
   * Some sales in the trailing window name no game (Steam has no primary app set for the
   * package) and could not be matched to this one, so units and revenue may be too low.
   */
  hasUnmatchedSales: boolean;
  /** Units sold in the trailing window, or null if only unmatched sales were found. */
  unitsTrailing30d: number | null;
  /** Net revenue (USD cents) in the trailing window, or null like unitsTrailing30d. */
  revenueTrailing30dCents: number | null;
  /** Net wishlist adds (adds − deletes − purchases) over the trailing window. */
  wishlistAdds30d: number | null;
  /** True outstanding wishlist total — reserved for Phase 4 full-history accumulation. */
  wishlistCount: number | null;
}

const STATS_TTL_MS = 60 * 60 * 1000;
const TRAILING_DAYS = 30;

// ---- endpoint wrappers -----------------------------------------------------

interface ChangedDatesResponse {
  response?: { dates?: string[]; result_highwatermark?: string };
}

function getChangedDates(key: string): Promise<ChangedDatesResponse> {
  return partnerGet("IPartnerFinancialsService/GetChangedDatesForPartner/v001", key, { highwatermark: 0 });
}

/** Every Pacific-time date (YYYY-MM-DD) with sales or activations on the whole account. */
export async function fetchSalesDates(key: string): Promise<Set<string>> {
  return new Set(((await getChangedDates(key)).response?.dates ?? []).map(normalizeSlashDate));
}

/**
 * Whether a key can read financial data, tested with the same API the stats use. Throws
 * PartnerAuthError when Steam rejects the key. Returns false when Steam accepts it but sends
 * nothing back: reportedly what a key without the sales permission gets, and possibly what an
 * account with no sales gets too.
 */
export async function canReadFinancials(key: string): Promise<boolean> {
  const r = (await getChangedDates(key)).response;
  return Boolean(r?.dates?.length || Number(r?.result_highwatermark ?? 0) > 0);
}

export interface DetailedSalesLine {
  date: string;
  line_item_type?: string;
  /** "Steam" for a store purchase, "Retail" for an activated key. */
  package_sale_type?: string;
  /** Set when the package was sold as part of a bundle. */
  bundleid?: number;
  /** Local-currency cents. */
  base_price?: number | string;
  sale_price?: number | string;
  combined_discount_id?: number;
  total_discount_percentage?: number;
  /** App the package belongs to. 0 means the developer never had one set. */
  primary_appid?: number;
  /** Only filled for in-game purchases. */
  appid?: number;
  packageid?: number;
  net_sales_usd?: string;
  gross_sales_usd?: string;
  net_units_sold?: number | string;
  gross_units_sold?: number | string;
}

interface DetailedSalesResponse {
  response?: {
    results?: DetailedSalesLine[];
    combined_discount_info?: { combined_discount_id?: number; total_discount_percentage?: number }[];
    max_id?: string;
  };
}

/** All sales line items for one Pacific-time date, following `max_id` pagination. */
export async function fetchDetailedSales(
  key: string,
  date: string,
): Promise<DetailedSalesLine[]> {
  const out: DetailedSalesLine[] = [];
  let highwatermark = 0;
  // Guard against unbounded loops; a single day rarely needs many pages.
  for (let page = 0; page < 50; page++) {
    const json = await partnerGet<DetailedSalesResponse>(
      "IPartnerFinancialsService/GetDetailedSales/v001",
      key,
      { date, highwatermark_id: highwatermark },
    );
    const results = json.response?.results ?? [];
    const discounts = new Map(
      (json.response?.combined_discount_info ?? []).map((d) => [d.combined_discount_id, d.total_discount_percentage]),
    );
    for (const line of results) {
      // Steam gives the percentage on the line or only in this lookup; accept either.
      if (line.combined_discount_id) line.total_discount_percentage ??= discounts.get(line.combined_discount_id);
      out.push(line);
    }
    const maxId = Number(json.response?.max_id ?? 0);
    if (!results.length || !maxId || maxId <= highwatermark) break;
    highwatermark = maxId;
  }
  return out;
}

interface WishlistReportResponse {
  response?: {
    appid?: number;
    date?: string;
    wishlist_summary?: {
      wishlist_adds?: number;
      wishlist_deletes?: number;
      wishlist_purchases?: number;
    };
    app_min_date?: string;
  };
}

export interface WishlistDay {
  date: string;
  /** False when Steam returned no report, as for an app this key does not cover. */
  reported: boolean;
  adds: number;
  deletes: number;
  purchases: number;
  /** First date Steam has wishlist data for this app. */
  firstDate: string | null;
}

/** Wishlist deltas for one app on one GMT date. */
export async function fetchWishlistReport(
  key: string,
  appid: number,
  date: string,
): Promise<WishlistDay> {
  const json = await partnerGet<WishlistReportResponse>(
    "IPartnerFinancialsService/GetAppWishlistReporting/v001",
    key,
    { appid, date },
  );
  const s = json.response?.wishlist_summary ?? {};
  return {
    date,
    reported: json.response?.wishlist_summary !== undefined,
    adds: s.wishlist_adds ?? 0,
    deletes: s.wishlist_deletes ?? 0,
    purchases: s.wishlist_purchases ?? 0,
    firstDate: json.response?.app_min_date ? normalizeSlashDate(json.response.app_min_date) : null,
  };
}

// ---- aggregation -----------------------------------------------------------

function lastNDates(now: Date, n: number, fmt: (d: Date) => string): string[] {
  const dates: string[] = [];
  // Start at yesterday — today's data isn't available yet.
  for (let i = 1; i <= n; i++) {
    dates.push(fmt(new Date(now.getTime() - i * 86_400_000)));
  }
  return dates;
}

export function unitsOf(line: DetailedSalesLine): number {
  const n = Number(line.net_units_sold ?? line.gross_units_sold ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Which app a sales line belongs to, as far as Steam says: an appid, or null if unassigned. */
function appOf(line: DetailedSalesLine): number | null {
  return line.primary_appid || line.appid || null;
}

/** Whether a line is this app's sale; "unknown" when Steam names no app and no package matches. */
export function matchesApp(line: DetailedSalesLine, appid: number, packageIds: number[]): boolean | "unknown" {
  const owner = appOf(line);
  if (owner !== null) return owner === appid;
  return packageIds.includes(line.packageid ?? 0) || "unknown";
}

/** One-way fingerprint, so private data is cached per key without storing the key itself. */
export function keyFingerprint(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/**
 * Trailing-window private stats for one app. Returns null when no key is connected, or when
 * the key has no data for this app, so the recommendation engine simply runs on public data.
 *
 * The cache entry is scoped to the key: only someone holding the same key can be served it.
 * Never cache partner data under an appid alone.
 *
 * `packageIds` are the app's store packages, used to match sales that name no app.
 */
export async function fetchPartnerStats(
  appid: number,
  creds: PartnerCredentials | null,
  now: Date = new Date(),
  packageIds: number[] = [],
): Promise<PartnerStats | null> {
  if (!creds?.webApiKey) return null;
  const key = creds.webApiKey;

  return cached(`partner:stats:${keyFingerprint(key)}:${appid}`, STATS_TTL_MS, async () => {
    // Sales — trailing Pacific-time dates, sum this app's net revenue + units.
    const salesDates = lastNDates(now, TRAILING_DAYS, toPacificDate);
    const salesByDate = await mapWithConcurrency(salesDates, FETCH_CONCURRENCY, (date) =>
      fetchDetailedSales(key, date),
    );
    let revenueCents = 0;
    let units = 0;
    let matched = false;
    let hasUnmatchedSales = false;
    for (const line of salesByDate.flat()) {
      const match = matchesApp(line, appid, packageIds);
      if (match === true) {
        matched = true;
        revenueCents += parseMoneyToCents(line.net_sales_usd);
        units += unitsOf(line);
      } else if (match === "unknown" && parseMoneyToCents(line.net_sales_usd) !== 0) {
        hasUnmatchedSales = true;
      }
    }

    // Wishlists — trailing GMT dates, sum net adds.
    const wishlistDates = lastNDates(now, TRAILING_DAYS, toGmtDate);
    const wishlistDays = await mapWithConcurrency(wishlistDates, FETCH_CONCURRENCY, (date) =>
      fetchWishlistReport(key, appid, date),
    );
    const hasWishlist = wishlistDays.some((d) => d.reported);
    if (!matched && !hasWishlist) return null; // someone else's game, or a key without access
    const wishlistNet = wishlistDays.reduce(
      (sum, d) => sum + d.adds - d.deletes - d.purchases,
      0,
    );

    const salesUnknown = !matched && hasUnmatchedSales;
    return {
      appid,
      connected: true,
      hasUnmatchedSales,
      unitsTrailing30d: salesUnknown ? null : units,
      revenueTrailing30dCents: salesUnknown ? null : revenueCents,
      wishlistAdds30d: hasWishlist ? wishlistNet : null,
      wishlistCount: null,
    };
  });
}
