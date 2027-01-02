import { fetchGameCore } from "./storeClient";
import { fetchMarketStats } from "./steamSpyClient";
import { findRivalAppids } from "./rivalSearch";
import { fetchCurrentPlayers } from "./webApiClient";
import { GameSnapshot, Rival } from "./types";

export const RIVAL_CANDIDATES = 8;

/** The rivals to compare with: paid, released games, best match first. */
export function pickRivals<T extends { isFree: boolean; releaseDate: string | null }>(candidates: T[]): T[] {
  return candidates.filter((c) => !c.isFree && c.releaseDate !== null).slice(0, 6);
}

/**
 * Assemble a full GameSnapshot from the public sources: core store data + SteamSpy
 * market stats + live players, plus rivals that share several of its tags.
 * Rival core data is fetched in parallel; failures for individual rivals are tolerated.
 */
export async function buildSnapshot(appid: number): Promise<GameSnapshot | null> {
  const core = await fetchGameCore(appid);
  if (!core) return null;

  const [stats, players] = await Promise.all([
    fetchMarketStats(appid),
    fetchCurrentPlayers(appid).catch(() => null),
  ]);
  stats.currentPlayers = players;

  const rivals = await buildRivals(appid, stats.topTags.length > 0 ? stats.topTags : core.genres);

  return {
    core,
    stats,
    rivals,
    capturedAt: new Date().toISOString(),
  };
}

async function buildRivals(appid: number, tags: string[]): Promise<Rival[]> {
  let candidateIds: number[] = [];
  try {
    candidateIds = await findRivalAppids(tags, appid, RIVAL_CANDIDATES);
  } catch (e) {
    console.error(`Rivals for ${appid} didn't load`, e);
    return [];
  }

  const cores = await Promise.all(
    candidateIds.map((id) => fetchGameCore(id).catch(() => null)),
  );

  return pickRivals(cores.filter((c) => c !== null))
    .map((c) => ({ ...c, onSale: c.currentDiscountPct > 0 }));
}

/** Fraction of rivals currently on sale, or null if there are no rivals. */
export function rivalsOnSaleFraction(rivals: Pick<Rival, "onSale">[]): number | null {
  if (rivals.length === 0) return null;
  return rivals.filter((r) => r.onSale).length / rivals.length;
}
