/**
 * Steam seasonal & themed sale calendar.
 *
 * Seasonal sales (Spring/Summer/Autumn/Winter) are the highest-visibility windows
 * and are exempt from the 30-day discount cooldown, so the recommendation engine
 * prefers aligning discounts to them. Dates shift from year to year and are
 * announced by Valve; this is a maintained config. Update when Valve publishes new dates.
 *
 * Dates are inclusive [start, end] in UTC (YYYY-MM-DD).
 */

export type SaleKind = "seasonal" | "themed";

export interface SteamSale {
  name: string;
  kind: SaleKind;
  start: string; // YYYY-MM-DD (UTC)
  end: string; // YYYY-MM-DD (UTC)
  /** Seasonal sales are exempt from the 30-day cooldown; most themed sales are not. */
  cooldownExempt: boolean;
}

/**
 * Seasonal sale windows, copied from Valve's published schedule:
 *   https://partner.steamgames.com/doc/marketing/upcoming_events
 * Sales start and end at 10am Pacific. Only add dates Valve has published: these are
 * shown to visitors on /steam-sale-dates and drive every recommendation.
 * The Autumn and Winter 2027 dates were not announced when this was last checked.
 */
export const SALES_LAST_CHECKED = "2027-01-01";

export const STEAM_SALES: SteamSale[] = [
  { name: "Winter Sale 2026", kind: "seasonal", start: "2026-12-17", end: "2027-01-04", cooldownExempt: true },
  { name: "Spring Sale 2027", kind: "seasonal", start: "2027-03-18", end: "2027-03-25", cooldownExempt: true },
  { name: "Summer Sale 2027", kind: "seasonal", start: "2027-06-24", end: "2027-07-08", cooldownExempt: true },
];

/**
 * Themed fests and Next Fest. Kept apart from STEAM_SALES because only games that fit
 * the theme can take part, so the engine must not recommend them to everyone.
 * Valve cancelled the February 2027 Next Fest.
 */
export const STEAM_FESTS: { name: string; start: string; end: string }[] = [
  { name: "Desktop Companion Fest", start: "2027-01-14", end: "2027-01-18" },
  { name: "Shop Keeper Fest", start: "2027-01-25", end: "2027-02-01" },
  { name: "Sheep Fest", start: "2027-02-04", end: "2027-02-08" },
  { name: "Couch Co-Op Fest", start: "2027-02-08", end: "2027-02-15" },
  { name: "Rhythm Fest", start: "2027-03-08", end: "2027-03-15" },
  { name: "Dinos vs. Robots Fest", start: "2027-03-29", end: "2027-04-05" },
  { name: "Racing Fest", start: "2027-04-12", end: "2027-04-19" },
  { name: "Witch Fest", start: "2027-04-22", end: "2027-04-26" },
  { name: "Fighting Fest", start: "2027-04-26", end: "2027-05-03" },
  { name: "Real-Time Strategy Fest", start: "2027-05-10", end: "2027-05-17" },
  { name: "Mountaineering Fest", start: "2027-05-31", end: "2027-06-03" },
  { name: "Steam Next Fest", start: "2027-06-14", end: "2027-06-21" },
];

function toDate(d: string): Date {
  return new Date(`${d}T00:00:00Z`);
}

/** Whether `now` falls within any sale window. Returns the sale, or null. */
export function activeSale(now: Date, sales: SteamSale[] = STEAM_SALES): SteamSale | null {
  const t = now.getTime();
  for (const s of sales) {
    if (t >= toDate(s.start).getTime() && t <= toDate(s.end).getTime() + 86_400_000 - 1) {
      return s;
    }
  }
  return null;
}

/** The next seasonal sale starting strictly after `now`, or null if none in the calendar. */
export function nextSeasonalSale(now: Date, sales: SteamSale[] = STEAM_SALES): SteamSale | null {
  const upcoming = sales
    .filter((s) => s.kind === "seasonal" && toDate(s.start).getTime() > now.getTime())
    .sort((a, b) => toDate(a.start).getTime() - toDate(b.start).getTime());
  return upcoming[0] ?? null;
}

export function daysUntil(target: string, now: Date): number {
  return Math.ceil((toDate(target).getTime() - now.getTime()) / 86_400_000);
}
