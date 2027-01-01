import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildReportCard } from "./build";
import { FileError, parseSteamFile } from "./csv";
import { addDays, addSale, datesBetween, mergeSeries, SalesSeries, WishlistSeries } from "./data";
import { fetchStretch, historyRange } from "./fromKey";
import { clearCache } from "@/lib/steam/cache";

/** Sales at $10 a copy: `units(date)` gives copies sold and the discount. */
function salesFrom(from: string, to: string, day: (d: string) => [units: number, pct: number]): SalesSeries {
  const days: SalesSeries["days"] = {};
  for (const d of datesBetween(from, to)) {
    const [units, discountPct] = day(d);
    if (units) addSale(days, d, { revenueCents: units * 10 * (100 - discountPct), packageId: "1", units, discountPct });
  }
  return { from, to, missing: [], days };
}
const within = (d: string, a: string, b: string) => d >= a && d <= b;
const SALE = ["2026-03-10", "2026-03-19"] as const; // 10 days
const oneSale = () =>
  salesFrom("2026-01-01", "2026-04-30", (d) => (within(d, ...SALE) ? [40, 50] : [4, 0]));
const wishlist = (from = "2025-12-01", to = "2026-04-30"): WishlistSeries => ({
  from,
  to,
  missing: [],
  days: Object.fromEntries(
    datesBetween(from, to).map((d) => [
      d,
      within(d, ...SALE) ? { adds: 50, deletes: 10, purchases: 20 } : { adds: 12, deletes: 1, purchases: 1 },
    ]),
  ),
});

describe("buildReportCard", () => {
  it("reports conversion, net wishlists and revenue against the days before", () => {
    const { sales } = buildReportCard(oneSale(), wishlist(), { releaseDate: "2026-01-01" });
    expect(sales).toHaveLength(1);
    const s = sales[0];
    expect([s.start, s.end, s.days, s.discountPct, s.ongoing]).toEqual([...SALE, 10, 50, false]);
    expect(s.revenuePerDay).toBe(20_000);
    expect(s.revenuePerDayBefore).toBe(4_000);
    expect(s.beforeDays).toBe(10);
    expect(s.revenueChangePct).toBeCloseTo(400);
    // 99 days from Dec 1 to Mar 9, 10 net a day.
    expect(s.wishlist).toMatchObject({ atStart: 990, net: 200, atEnd: 1190 });
    expect(s.wishlist!.conversionPct).toBeCloseTo((200 / 990) * 100);
    expect(s.wishlist!.usualConversionPct).toBeCloseTo((10 / 890) * 100);
  });

  it("gives no conversion when wishlist history is incomplete", () => {
    const late = buildReportCard(oneSale(), wishlist("2026-02-01"), { releaseDate: "2026-01-01" });
    expect(late.hasWishlistTotal).toBe(false);
    expect(late.sales[0].wishlist).toMatchObject({ net: 200, atStart: null, conversionPct: null });

    const holed = { ...wishlist(), missing: ["2026-01-05"] };
    expect(buildReportCard(oneSale(), holed).sales[0].wishlist!.conversionPct).toBeNull();

    const missingInSale = { ...wishlist(), missing: ["2026-03-12"] };
    expect(buildReportCard(oneSale(), missingInSale).sales[0].wishlist).toBeNull();
  });

  it("separates back-to-back sales and doesn't compare against the earlier one", () => {
    const sales = salesFrom("2026-01-01", "2026-04-30", (d) =>
      within(d, ...SALE) ? [40, 50] : within(d, "2026-03-23", "2026-03-30") ? [40, 30] : [4, 0],
    );
    const [second, first] = buildReportCard(sales, null).sales;
    expect([first.discountPct, second.discountPct]).toEqual([50, 30]);
    expect(second).toMatchObject({ noComparison: "previous-sale", revenuePerDayBefore: null, wishlist: null });
  });

  it("keeps one sale whole across days without a purchase, for slow sellers", () => {
    const sales = salesFrom("2026-01-01", "2026-04-30", (d) =>
      within(d, ...SALE) ? [Number(d.slice(-1)) % 3 === 0 ? 1 : 0, 50] : [1, 0],
    );
    const { sales: found } = buildReportCard(sales, null);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ start: "2026-03-10", end: "2026-03-19" });
  });

  it("ignores coupons, a lone discounted copy and discounted DLC", () => {
    const sales = salesFrom("2026-01-01", "2026-04-30", () => [10, 0]);
    sales.days["2026-02-01"].packs["1"]["90"] = 2; // coupons among full-price copies
    addSale(sales.days, "2026-02-10", { revenueCents: 100, packageId: "dlc", units: 1, discountPct: 50 });
    expect(buildReportCard(sales, null).sales).toEqual([]);
  });

  it("marks launch discounts, unknown starts and sales still running", () => {
    const launch = salesFrom("2026-01-01", "2026-04-30", (d) =>
      d < "2026-02-01" ? [0, 0] : d < "2026-02-08" ? [20, 10] : [4, 0],
    );
    expect(buildReportCard(launch, null).sales[0].noComparison).toBe("launch");
    const cut = salesFrom("2026-03-12", "2026-03-15", () => [20, 50]);
    expect(buildReportCard(cut, null).sales[0]).toMatchObject({ startUnknown: true, ongoing: true, noComparison: "data-starts" });
  });
});

describe("mergeSeries", () => {
  it("counts overlapping days once and marks gaps as missing", () => {
    const a = salesFrom("2026-01-01", "2026-01-10", () => [1, 0]);
    const b = salesFrom("2026-01-08", "2026-01-12", () => [5, 0]);
    const c = salesFrom("2026-01-15", "2026-01-16", () => [1, 0]);
    const m = mergeSeries([a, b, c])!;
    expect(m.days["2026-01-09"].revenueCents).toBe(1000);
    expect(m.missing).toEqual(["2026-01-13", "2026-01-14"]);
  });
});

const GAME = { name: "My Game", packageIds: [77] };
const SALES_HEAD =
  "Date, Bundle(ID#),Bundle Name,Product(ID#),Product Name,Type,Game,Platform,Country Code,Country,Region,Gross Units Sold,Chargeback/Returns,Net Units Sold,Base Price,Sale Price,Currency,Gross Steam Sales (USD),Chargeback/Returns (USD),VAT/Tax (USD),Net Steam Sales (USD),Tag";
const row = (o: { bundle?: number; pack?: number; type?: string; game?: string; base?: string; sale?: string; net?: string }) =>
  `2026-01-02,${o.bundle ?? -1},Direct Package Sale,${o.pack ?? 77},"Edition, deluxe",${o.type ?? "Steam"},"${o.game ?? "My Game™ "}",Windows,DK,Denmark,Western Europe,2,0,2,${o.base ?? "20.00"},${o.sale ?? "10.00"},EUR,20.00,0,0,${o.net ?? "18.5000"},""`;
const salesFile = (...rows: string[]) =>
  ["sep=,", "Steam Sales data for Me: 2026-01-01 - 2026-01-31", "", SALES_HEAD, ...rows].join("\r\n");

describe("parseSteamFile", () => {
  it("reads a sales file, keeping only this game and only direct sales as discounts", () => {
    const f = parseSteamFile(
      salesFile(
        row({}),
        row({ bundle: 5, pack: 77 }),
        row({ type: "Retail", base: "0.00", sale: "0.00", net: "0.0000" }),
        row({ pack: 99, game: "Other", net: "500.00" }),
      ),
      GAME,
    );
    expect(f.kind).toBe("sales");
    expect(f.data).toMatchObject({ from: "2026-01-01", to: "2026-01-31", missing: [] });
    expect(f.data.days["2026-01-02"]).toEqual({ revenueCents: 3700, packs: { "77": { "50": 2 } } });
  });

  it("finds a renamed game by its store package", () => {
    const f = parseSteamFile(salesFile(row({ game: "Old Name" }), row({ game: "Other", pack: 9 })), GAME);
    expect(f.data.days["2026-01-02"]).toMatchObject({ revenueCents: 1850 });
  });

  it("rejects a file about other games and flags a single unknown name", () => {
    expect(() => parseSteamFile(salesFile(row({ game: "A", pack: 1 }), row({ game: "B", pack: 2 })), GAME)).toThrow(/A, B/);
    expect(parseSteamFile(salesFile(row({ game: "A", pack: 1 })), GAME).notice).toContain("“A”");
  });

  it("reads a wishlist file", () => {
    const text =
      "sep=,\nSteam Wishlisting data for 2026-01-01 - 2026-01-31\n\nDateLocal,Game,Adds,Deletes,PurchasesAndActivations,Gifts\n2026-01-02,My Game,25,3,4,1\n";
    const f = parseSteamFile(text, GAME);
    expect(f).toMatchObject({ kind: "wishlist", notice: null, data: { from: "2026-01-01", to: "2026-01-31" } });
    expect(f.data.days).toEqual({ "2026-01-02": { adds: 25, deletes: 3, purchases: 4 } });
  });

  it("explains files it can't read", () => {
    expect(() => parseSteamFile("a,b\n1,2", GAME)).toThrow(FileError);
    expect(() => parseSteamFile(`${SALES_HEAD}\n${row({}).replace("2026-01-02", "1/2/2026")}`, GAME)).toThrow(/Excel/);
  });
});

describe("history from a key", () => {
  const OWNER = "OWNERKEY_0123456789";
  const OTHER = "OTHERKEY_0123456789";
  beforeEach(() => {
    clearCache();
    vi.stubGlobal("fetch", async (input: URL) => {
      const q = input.searchParams;
      const mine = q.get("key") === OWNER;
      let response: object = {};
      if (mine && input.pathname.includes("ChangedDates")) response = { dates: ["2026/01/02"] };
      if (mine && input.pathname.includes("Wishlist") && q.get("date") !== "2026-01-31")
        response = { app_min_date: "2025-06-01", wishlist_summary: { wishlist_adds: 3 } };
      if (mine && input.pathname.includes("DetailedSales"))
        response = {
          results: [
            { primary_appid: 10, packageid: 77, package_sale_type: "Steam", line_item_type: "Package", base_price: "1999", sale_price: "1199", combined_discount_id: 8, gross_units_sold: 5, net_units_sold: 4, net_sales_usd: "40.00" },
            { primary_appid: 10, packageid: 77, package_sale_type: "Retail", base_price: "1999", sale_price: "0", gross_units_sold: 0, net_sales_usd: "0" },
            { primary_appid: 99, packageid: 5, gross_units_sold: 5, net_sales_usd: "900.00" },
          ],
          combined_discount_info: [{ combined_discount_id: 8, total_discount_percentage: 40 }],
        };
      return { ok: true, status: 200, json: async () => ({ response }) };
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const ask = { from: "2026-01-01", to: "2026-01-03", withSales: true };

  it("falls back a day when yesterday isn't ready, and starts at Steam's first date", async () => {
    const range = await historyRange(OWNER, 10, new Date("2026-02-01T20:00:00Z"));
    expect(range).toEqual({ wishlistFrom: "2025-06-01", salesFrom: "2025-06-01", to: "2026-01-30" });
  });

  it("collects this app's sales with Steam's own discount figure", async () => {
    const s = await fetchStretch(OWNER, 10, [77], ask);
    expect(s.sales!.days).toEqual({ "2026-01-02": { revenueCents: 4000, packs: { "77": { "40": 5 } } } });
    expect(s.wishlist!.days["2026-01-03"]).toEqual({ adds: 3, deletes: 0, purchases: 0 });
  });

  it("never shows one key's figures to another key, and doesn't read no answer as zero", async () => {
    await fetchStretch(OWNER, 10, [77], ask);
    const other = await fetchStretch(OTHER, 10, [77], ask);
    expect(other.sales!.days).toEqual({});
    expect(other.wishlist).toMatchObject({ days: {}, missing: datesBetween("2026-01-01", "2026-01-03") });
    expect(await historyRange(OTHER, 10)).toBeNull();
  });
});

it("steps dates across a daylight saving change", () => {
  expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
});
