import { fetchGameCore } from "./storeClient";
import { fetchMarketStats } from "./steamSpyClient";
import { findRivalAppids } from "./rivalSearch";
import { fetchPriceHistory } from "./priceHistory";
import { fetchCurrentPlayers } from "./webApiClient";
import { GameSnapshot, Rival } from "./types";

/**
 * Assemble a full GameSnapshot from the public sources: core store data + SteamSpy
 * market stats + live players + past discounts, plus rivals that share several of its tags.
 * Rival core data is fetched in parallel; failures for individual rivals are tolerated.
 */
export async function buildSnapshot(appid: number): Promise<GameSnapshot | null> {
  const core = await fetchGameCore(appid);
  if (!core) return null;

  const [stats, players, history] = await Promise.all([
    fetchMarketStats(appid),
    fetchCurrentPlayers(appid).catch(() => null),
    fetchPriceHistory(appid),
  ]);
  stats.currentPlayers = players;

  const rivals = await buildRivals(appid, stats.topTags.length > 0 ? stats.topTags : core.genres);

  return {
    core,
    history,
    stats,
    rivals,
    capturedAt: new Date().toISOString(),
  };
}

async function buildRivals(appid: number, tags: string[]): Promise<Rival[]> {
  let candidateIds: number[] = [];
  try {
    candidateIds = await findRivalAppids(tags, appid, 8);
  } catch (e) {
    console.error(`Rivals for ${appid} didn't load`, e);
    return [];
  }

  const cores = await Promise.all(
    candidateIds.map((id) => fetchGameCore(id).catch(() => null)),
  );

  return cores
    .filter((c): c is NonNullable<typeof c> => c !== null && !c.isFree && c.releaseDate !== null)
    .slice(0, 6)
    .map((c) => ({ ...c, onSale: c.currentDiscountPct > 0 }));
}

/** Fraction of rivals currently on sale, or null if there are no rivals. */
export function rivalsOnSaleFraction(rivals: Rival[]): number | null {
  if (rivals.length === 0) return null;
  return rivals.filter((r) => r.onSale).length / rivals.length;
}
