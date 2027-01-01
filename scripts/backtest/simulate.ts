/**
 * Replays the real recommendation engine day by day over April 2019 to August 2020.
 * The engine sees only the release date and the discounts it has already recommended.
 *
 *   npx vite-node scripts/backtest/simulate.ts games.json schedule.json
 *
 * games.json: [{ appid, release: "YYYY-MM-DD" }]
 * Output, per game: the discounts each version of the tool would have run.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { recommend } from "../../lib/recommendation/engine";
import type { SteamSale } from "../../lib/salesCalendar";

// `end` is the last full discounted day: the price data shows discounts gone the next day.
const sale = (name: string, start: string, end: string): SteamSale => ({
  name, start, end, kind: "seasonal", cooldownExempt: true,
});

/** The seasonal sales in the test period. Lunar New Year stands in for the later Spring Sale. */
const TEST_SALES = [
  sale("Summer 2019", "2019-06-25", "2019-07-08"),
  sale("Autumn 2019", "2019-11-26", "2019-12-02"),
  sale("Winter 2019", "2019-12-19", "2020-01-01"),
  sale("Lunar New Year 2020", "2020-01-23", "2020-01-26"),
  sale("Summer 2020", "2020-06-25", "2020-07-08"),
];
const TEST_START = "2019-04-07";
const TEST_END = "2020-08-12";
const DAY = 86_400_000;

/** Approximate earlier sales, used only to count discounts a game would have run before the test. */
const EARLIER_SALES: SteamSale[] = [];
for (let y = 2005; y <= 2019; y++) {
  EARLIER_SALES.push(sale(`Lunar New Year ${y}`, `${y}-02-10`, `${y}-02-14`));
  if (y === 2019) break;
  EARLIER_SALES.push(
    sale(`Summer ${y}`, `${y}-06-22`, `${y}-07-04`),
    sale(`Autumn ${y}`, `${y}-11-22`, `${y}-11-27`),
    sale(`Winter ${y}`, `${y}-12-21`, `${y + 1}-01-02`),
  );
}
const ALL_SALES = [...EARLIER_SALES, ...TEST_SALES];

interface Cut { sale: string; start: string; end: string; pct: number }

function replay(release: string, useHistory: boolean): Cut[] {
  const cuts: Cut[] = [];
  const first = Date.parse(useHistory ? release : TEST_START);
  for (let t = Math.max(first, Date.parse("2005-01-01")); t <= Date.parse(TEST_END); t += DAY) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (day < release) continue;
    const last = cuts[cuts.length - 1];
    if (last && day <= last.end) continue; // discount running or already scheduled
    const rec = recommend(
      {
        currentPriceCents: 1999, basePriceCents: 1999, currentDiscountPct: 0,
        releaseDate: release,
        // The live site has no discount history, so it always sends these two as null and 0.
        // The with-history run leaves the cooldown out too: seasonal sales are exempt from it, but
        // the engine does not know that and would wrongly block the Winter Sale after the Autumn one.
        lastDiscountEndedAt: null,
        priorDiscountCount: useHistory ? cuts.length : 0,
        lastPriceIncreaseAt: null, playerTrend: null, rivalsOnSaleFraction: null,
        wishlistCount: null, recentWishlistAdds: null,
        now: new Date(t),
      },
      ALL_SALES,
    );
    if (rec.action === "discount_now" && rec.window && rec.suggestedDiscountPct) {
      const start = rec.window.start > day ? rec.window.start : day;
      cuts.push({ sale: rec.window.label, start, end: rec.window.end, pct: rec.suggestedDiscountPct });
    }
  }
  return cuts.filter((c) => c.end >= TEST_START);
}

const [inPath, outPath] = process.argv.slice(-2);
const games: { appid: number; release: string }[] = JSON.parse(readFileSync(inPath, "utf8"));
writeFileSync(
  outPath,
  JSON.stringify(games.map((g) => ({ appid: g.appid, live: replay(g.release, false), history: replay(g.release, true) }))),
);
console.log(`${games.length} games replayed`);
