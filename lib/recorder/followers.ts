/**
 * Follower count of a game's Steam community group, the number shown as "Followers" on Steam:
 *   https://steamcommunity.com/games/<appid>/memberslistxml/?xml=1
 * Public, no key, one game per request.
 */

export class SteamBusyError extends Error {}

export function parseFollowers(xml: string): number | null {
  const count = /<groupDetails>[\s\S]*?<memberCount>(\d+)<\/memberCount>/.exec(xml)?.[1];
  return count ? Number(count) : null;
}

/** Null when the game has no follower count. Throws SteamBusyError when Steam asks us to slow down. */
export async function fetchFollowers(appid: number): Promise<number | null> {
  const res = await fetch(`https://steamcommunity.com/games/${appid}/memberslistxml/?xml=1`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 429 || res.status === 403) throw new SteamBusyError(`Steam followers -> HTTP ${res.status}`);
  if (!res.ok) throw new Error(`Steam followers ${appid} -> HTTP ${res.status}`);
  return parseFollowers(await res.text());
}
