import { cached } from "./cache";

/**
 * Finds a game's closest rivals with the Steam Store's own search, which can require
 * several tags at once and lists the most relevant matches first.
 */

const SEARCH_URL = "https://store.steampowered.com/search/results/";
const TAGS_URL = "https://store.steampowered.com/tagdata/populartags/english";
const TTL_MS = 12 * 60 * 60 * 1000;
const TAG_LIST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Tags on so many games that sharing one says nothing about being a rival. */
const BROAD_TAGS = new Set([
  "indie", "action", "adventure", "casual", "strategy", "simulation", "rpg", "sports",
  "singleplayer", "multiplayer", "co-op", "online co-op", "local co-op", "local multiplayer", "pvp", "pve",
  "2d", "3d", "first-person", "third person", "controller", "early access", "free to play",
  "great soundtrack", "atmospheric", "story rich", "difficult", "relaxing", "funny", "cute", "colorful",
  "female protagonist", "replay value", "family friendly", "classic", "masterpiece", "moddable",
  "pixel graphics", "stylized", "realistic", "violent", "gore", "blood", "mature", "nudity", "sexual content",
]);

/** The tags that say what kind of game this is, most-voted first. Falls back to broad ones. */
export function definingTags(tags: string[]): string[] {
  const clean = tags.map((t) => t.trim());
  const specific = clean.filter((t) => !BROAD_TAGS.has(t.toLowerCase()));
  return specific.length >= 2 ? specific : [...specific, ...clean.filter((t) => !specific.includes(t))];
}

/** Appids of the paid games in the store's search-results HTML, in order. */
export function parseSearchResults(html: string): number[] {
  return html
    .split("<a ")
    .slice(1)
    .flatMap((row) => {
      const appid = Number(/data-ds-appid="(\d+)"/.exec(row)?.[1]);
      const price = Number(/data-price-final="(\d+)"/.exec(row)?.[1]);
      return appid && price > 0 ? [appid] : [];
    });
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { "Accept-Language": "en" } });
  if (!res.ok) throw new Error(`Steam Store ${url} -> HTTP ${res.status}`);
  return (await res.json()) as T;
}

function tagIdsByName(): Promise<Map<string, number>> {
  return cached("store:tags", TAG_LIST_TTL_MS, async () => {
    const list = await getJson<{ tagid: number; name: string }[]>(TAGS_URL);
    return new Map(list.map((t) => [t.name.trim().toLowerCase(), t.tagid]));
  });
}

function searchByTags(tagIds: number[]): Promise<number[]> {
  const tags = tagIds.join(",");
  return cached(`store:search:${tags}`, TTL_MS, async () => {
    const qs = new URLSearchParams({
      tags,
      category1: "998", // games only, no DLC or soundtracks
      count: "50",
      infinite: "1",
      cc: "us",
      l: "en",
    });
    const json = await getJson<{ results_html: string }>(`${SEARCH_URL}?${qs}`);
    return parseSearchResults(json.results_html);
  });
}

/**
 * Appids of the closest rivals. Requires the game's top three defining tags together, and
 * drops to two when too few games share all three.
 */
export async function findRivalAppids(tags: string[], appid: number, limit: number): Promise<number[]> {
  const ids = await tagIdsByName();
  const wanted = definingTags(tags)
    .map((t) => ids.get(t.toLowerCase()))
    .filter((id): id is number => id !== undefined)
    .slice(0, 3);
  if (wanted.length < 2) return [];

  const found = new Set<number>();
  for (const n of [3, 2]) {
    if (wanted.length < n) continue;
    for (const id of await searchByTags(wanted.slice(0, n))) if (id !== appid) found.add(id);
    if (found.size >= limit) break;
  }
  return [...found].slice(0, limit);
}
