/**
 * Price, discount, release and review count for many games in one request, with no key:
 *   https://api.steampowered.com/IStoreBrowseService/GetItems/v1/
 * The appdetails endpoint the site uses takes one game per request, which is too slow for a daily job.
 */

const ITEMS_URL = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/";
export const ITEMS_PER_REQUEST = 50;

export interface StoreItem {
  appid: number;
  name: string;
  isFree: boolean;
  /** ISO date, or null if the game isn't out yet. */
  releaseDate: string | null;
  /** US price in cents, or null if the game has no price right now. */
  priceCents: number | null;
  basePriceCents: number | null;
  discountPct: number;
  discountEndsAt: Date | null;
  reviewCount: number | null;
  reviewPositivePct: number | null;
}

interface RawItem {
  appid?: number;
  success?: number;
  name?: string;
  is_free?: boolean;
  release?: { steam_release_date?: number; is_coming_soon?: boolean };
  reviews?: { summary_filtered?: { review_count?: number; percent_positive?: number } };
  best_purchase_option?: {
    final_price_in_cents?: string;
    original_price_in_cents?: string;
    discount_pct?: number;
    active_discounts?: { discount_end_date?: number }[];
  };
}

export function parseItem(raw: RawItem): StoreItem | null {
  if (!raw.appid || raw.success !== 1 || !raw.name) return null;
  const isFree = raw.is_free === true;
  const option = raw.best_purchase_option;
  const price = option?.final_price_in_cents ? Number(option.final_price_in_cents) : isFree ? 0 : null;
  const released = raw.release?.steam_release_date;
  const discountEnd = option?.active_discounts?.[0]?.discount_end_date;
  const reviews = raw.reviews?.summary_filtered;
  return {
    appid: raw.appid,
    name: raw.name,
    isFree,
    releaseDate:
      released && !raw.release?.is_coming_soon ? new Date(released * 1000).toISOString().slice(0, 10) : null,
    priceCents: price,
    // Steam leaves the original price out when there is no discount.
    basePriceCents: option?.original_price_in_cents ? Number(option.original_price_in_cents) : price,
    discountPct: option?.discount_pct ?? 0,
    discountEndsAt: discountEnd ? new Date(discountEnd * 1000) : null,
    reviewCount: reviews?.review_count ?? null,
    reviewPositivePct: reviews?.percent_positive ?? null,
  };
}

/** Up to ITEMS_PER_REQUEST games. Games Steam doesn't return are left out. */
export async function fetchStoreItems(appids: number[]): Promise<StoreItem[]> {
  const input = {
    ids: appids.map((appid) => ({ appid })),
    context: { language: "english", country_code: "US" },
    data_request: { include_release: true, include_reviews: true },
  };
  const res = await fetch(`${ITEMS_URL}?${new URLSearchParams({ input_json: JSON.stringify(input) })}`, {
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Steam GetItems -> HTTP ${res.status}`);
  const json = (await res.json()) as { response?: { store_items?: RawItem[] } };
  return (json.response?.store_items ?? []).flatMap((raw) => parseItem(raw) ?? []);
}
