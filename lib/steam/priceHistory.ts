import { cached } from "./cache";
import { PriceHistory } from "./types";

/**
 * Past Steam prices from IsThereAnyDeal (https://docs.isthereanydeal.com). Steam publishes
 * no discount history itself. Needs a free key in ITAD_API_KEY. Without one, or when the
 * service fails, the history is null and the engine says it doesn't know past discounts.
 */

const API_URL = "https://api.isthereanydeal.com";
const STEAM_SHOP_ID = "61";
const TTL_MS = 6 * 60 * 60 * 1000;
const TIMEOUT_MS = 5000;

export interface PriceChange {
  timestamp: string;
  /** Null when the game was taken off sale. */
  deal: { regular: { amountInt: number }; cut: number } | null;
}

/** Turn a log of price changes, in any order, into what the engine needs. */
export function summarizeHistory(log: PriceChange[], now: Date): PriceHistory {
  const changes = [...log].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  let discountCount = 0;
  let deepestPct = 0;
  let lastDiscountEndedAt: string | null = null;
  let lastPriceIncreaseAt: string | null = null;
  let onSale = false;
  let regular: number | null = null;

  for (const { timestamp, deal } of changes) {
    const cut = deal?.cut ?? 0;
    const at = new Date(timestamp).toISOString();
    if (cut > 0 && !onSale) discountCount++;
    if (cut === 0 && onSale) lastDiscountEndedAt = at;
    onSale = cut > 0;
    deepestPct = Math.max(deepestPct, cut);
    if (deal) {
      if (regular !== null && deal.regular.amountInt > regular) lastPriceIncreaseAt = at;
      regular = deal.regular.amountInt;
    }
  }
  // The log can lag the store by hours. If the store shows full price, this one just ended.
  if (onSale) lastDiscountEndedAt = now.toISOString();

  return { discountCount, deepestPct, lastDiscountEndedAt, lastPriceIncreaseAt };
}

async function itadGet<T>(path: string, key: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${API_URL}${path}?${new URLSearchParams(params)}`, {
    headers: { "ITAD-API-Key": key },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`IsThereAnyDeal ${path} -> HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** A game's US discount history, or null when it isn't known. Never throws. */
export async function fetchPriceHistory(appid: number, now: Date = new Date()): Promise<PriceHistory | null> {
  const key = process.env.ITAD_API_KEY;
  if (!key) return null;
  try {
    return await cached(`itad:history:${appid}`, TTL_MS, async () => {
      const match = await itadGet<{ found: boolean; game?: { id: string } }>("/games/lookup/v1", key, {
        appid: String(appid),
      });
      if (!match.found || !match.game) return null;
      const log = await itadGet<PriceChange[]>("/games/history/v2", key, {
        id: match.game.id,
        country: "US",
        shops: STEAM_SHOP_ID,
        since: "2010-01-01T00:00:00Z", // the API returns only recent changes unless told otherwise
      });
      return log.length > 0 ? summarizeHistory(log, now) : null;
    });
  } catch (e) {
    console.error(`Price history for ${appid} didn't load`, e);
    return null;
  }
}
