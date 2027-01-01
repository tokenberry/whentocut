import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { isDate, spanDays } from "@/lib/saleReport/data";
import { fetchStretch, historyRange, MAX_STRETCH_DAYS } from "@/lib/saleReport/fromKey";
import { PartnerApiError, PartnerAuthError } from "@/lib/steam/partnerApiClient";
import { resolvePartnerCreds } from "@/lib/steam/partnerCreds";
import { fetchGameCore } from "@/lib/steam/storeClient";

/** Private revenue data: no browser, proxy or CDN may keep a copy. */
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * GET /api/sale-report/:appid                    which dates the signed-in user's key covers
 * GET /api/sale-report/:appid?from=&to=&sales=1  daily figures for a stretch of up to 31 days
 *
 * Always reads with the signed-in user's own key, so Steam itself decides which games they can see.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ appid: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return reply({ error: "Sign in to use your Steamworks key." }, 401);

  const appid = Number((await params).appid);
  if (!Number.isInteger(appid) || appid <= 0) return reply({ error: "Invalid app ID" }, 400);

  const q = req.nextUrl.searchParams;
  const [from, to] = [q.get("from"), q.get("to")];
  const isStretch = from !== null || to !== null;
  if (isStretch && !(isDate(from) && isDate(to) && from <= to && spanDays(from, to) <= MAX_STRETCH_DAYS))
    return reply({ error: "Invalid dates" }, 400);

  try {
    const creds = await resolvePartnerCreds(session.user.id);
    if (!creds) return reply({ error: "Connect a Steamworks key on your account page first." }, 409);
    if (!isStretch) {
      const range = await historyRange(creds.webApiKey, appid);
      return range ? reply(range) : reply({ error: "Your Steamworks key has no data for this game." }, 404);
    }
    // Let a store failure fail the request: without package IDs, sales could go unmatched and be cached.
    const core = await fetchGameCore(appid);
    return reply(
      await fetchStretch(creds.webApiKey, appid, core?.packageIds ?? [], {
        from: from!,
        to: to!,
        withSales: q.get("sales") === "1",
      }),
    );
  } catch (e) {
    if (e instanceof PartnerAuthError)
      return reply({ error: "Steam rejected your key. Connect it again on your account page." }, 403);
    if (e instanceof PartnerApiError) return reply({ error: "Steam didn't answer. Try again in a few minutes." }, 502);
    console.error(`Sale report ${appid} failed`, e);
    return reply({ error: "Something went wrong. Try again in a few minutes." }, 500);
  }
}
