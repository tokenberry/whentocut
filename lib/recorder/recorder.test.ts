import type { DailyRecord } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchFollowers, parseFollowers, SteamBusyError } from "./followers";
import { adviceFor } from "./record";
import { parseItem } from "./steamItems";

afterEach(() => vi.unstubAllGlobals());

describe("parseItem", () => {
  const terraria = {
    appid: 105600, success: 1, name: "Terraria",
    release: { steam_release_date: 1305568020 },
    reviews: { summary_filtered: { review_count: 1258051, percent_positive: 97 } },
  };

  it("reads a discounted game", () => {
    const item = parseItem({
      ...terraria,
      best_purchase_option: {
        final_price_in_cents: "499", original_price_in_cents: "999", discount_pct: 50,
        active_discounts: [{ discount_end_date: 1799085600 }],
      },
    });
    expect(item).toMatchObject({
      priceCents: 499, basePriceCents: 999, discountPct: 50, releaseDate: "2011-05-16", reviewCount: 1258051,
    });
    expect(item?.discountEndsAt?.toISOString()).toBe("2027-01-04T18:00:00.000Z");
  });

  it("uses the price as the base price when nothing is discounted", () => {
    expect(parseItem({ ...terraria, best_purchase_option: { final_price_in_cents: "999" } })).toMatchObject({
      priceCents: 999, basePriceCents: 999, discountPct: 0, discountEndsAt: null,
    });
  });

  it("keeps an unknown price apart from a free game", () => {
    expect(parseItem(terraria)?.priceCents).toBeNull();
    expect(parseItem({ ...terraria, is_free: true })?.priceCents).toBe(0);
  });

  it("skips games Steam doesn't return", () => {
    expect(parseItem({ appid: 1, success: 15 })).toBeNull();
  });
});

describe("followers", () => {
  const xml = (n: string) =>
    `<memberList><groupID64>1</groupID64><groupDetails><groupName>x</groupName><memberCount>${n}</memberCount></groupDetails><memberCount>9</memberCount></memberList>`;

  it("reads the count", () => {
    expect(parseFollowers(xml("12345"))).toBe(12345);
    expect(parseFollowers("<html>Error</html>")).toBeNull();
  });

  it("tells a rate limit apart from other failures", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 429 }));
    await expect(fetchFollowers(1)).rejects.toBeInstanceOf(SteamBusyError);
  });
});

describe("adviceFor", () => {
  const now = new Date("2026-04-01T20:00:00Z");
  const day = new Date("2026-04-01T00:00:00Z");
  const record = (appid: number, over: Partial<DailyRecord> = {}): DailyRecord => ({
    appid, day, capturedAt: now, priceCents: 999, basePriceCents: 999, discountPct: 0, discountEndsAt: null,
    isFree: false, releaseDate: new Date("2024-01-01"), reviewCount: null, reviewPositivePct: null, followers: null,
    ...over,
  });
  const game = { appid: 1, rivalAppids: [2, 3, 4, 5], rivalsSearchedAt: now };

  it("compares with paid, released rivals recorded that day", () => {
    const records = new Map(
      [record(1), record(2, { discountPct: 40 }), record(3), record(4, { isFree: true })].map((r) => [r.appid, r]),
    );
    expect(adviceFor(game, records, day, now)).toMatchObject({ rivalsOnSaleFraction: 0.5, rivalAppids: [2, 3] });
  });

  it("gives no advice for free, unpriced or unreleased games, or before rivals are known", () => {
    for (const over of [{ isFree: true }, { priceCents: null }, { releaseDate: null }])
      expect(adviceFor(game, new Map([[1, record(1, over)]]), day, now)).toBeNull();
    expect(adviceFor({ ...game, rivalsSearchedAt: null }, new Map([[1, record(1)]]), day, now)).toBeNull();
  });
});
