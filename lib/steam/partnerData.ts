import { fetchPartnerStats, PartnerStats } from "./partnerClient";
import { resolvePartnerCreds } from "./partnerCreds";
import { PartnerApiError } from "./partnerApiClient";
import { fetchGameCore } from "./storeClient";

/**
 * Resolve the user's own key and fetch the owner's
 * private stats for an app, degrading to null on any partner-API error (private data is
 * always optional — the engine runs on public data alone).
 */
export async function getPartnerStatsForApp(
  appid: number,
  userId?: string | null,
  now?: Date,
): Promise<PartnerStats | null> {
  const creds = await resolvePartnerCreds(userId);
  if (!creds) return null;
  // Callers have just loaded the store page, so this is normally a cache hit.
  const core = await fetchGameCore(appid).catch(() => null);
  try {
    return await fetchPartnerStats(appid, creds, now, core?.packageIds);
  } catch (e) {
    if (e instanceof PartnerApiError) return null; // bad key / permission / outage
    throw e;
  }
}
