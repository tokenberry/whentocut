/**
 * Daily sales and wishlist figures for one game, in the same shape whether they came from the
 * Steamworks API or from the developer's own CSV files. Safe to import from client components.
 */

export interface SalesDay {
  /** Net revenue in USD cents: after returns and tax, before Steam's share. */
  revenueCents: number;
  /** Copies sold directly on the store (no keys, no bundles): package ID -> discount % -> units. */
  packs: Record<string, Record<string, number>>;
}

export interface WishlistCounts {
  adds: number;
  deletes: number;
  purchases: number;
}

/**
 * Days from `from` to `to` (YYYY-MM-DD, inclusive). A day in neither `days` nor `missing` had no
 * activity; a day in `missing` is unknown and must never be read as zero.
 */
export interface Series<T> {
  from: string;
  to: string;
  missing: string[];
  days: Record<string, T>;
}

export type SalesSeries = Series<SalesDay>;
export type WishlistSeries = Series<WishlistCounts>;

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Days from `a` to `b`, counting both ends. */
export function spanDays(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000) + 1;
}

export function datesBetween(from: string, to: string): string[] {
  return Array.from({ length: Math.max(0, spanDays(from, to)) }, (_, i) => addDays(from, i));
}

/** A real calendar date written YYYY-MM-DD. */
export function isDate(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && addDays(s, 0) === s;
}

/**
 * Join pieces into one series. Where pieces overlap, a day is taken whole from the first piece
 * that knows it, so the same file added twice is not counted twice. Gaps between pieces are missing.
 */
export function mergeSeries<T>(parts: Series<T>[]): Series<T> | null {
  if (!parts.length) return null;
  const from = parts.reduce((m, p) => (p.from < m ? p.from : m), parts[0].from);
  const to = parts.reduce((m, p) => (p.to > m ? p.to : m), parts[0].to);
  const known = new Set<string>();
  const days: Record<string, T> = {};
  for (const p of parts) {
    const unknown = new Set(p.missing);
    for (const d of datesBetween(p.from, p.to)) {
      if (known.has(d) || unknown.has(d)) continue;
      known.add(d);
      if (p.days[d]) days[d] = p.days[d];
    }
  }
  return { from, to, days, missing: datesBetween(from, to).filter((d) => !known.has(d)) };
}

/** Add one sales line to its day. `discountPct` is null for anything but a direct store sale. */
export function addSale(
  days: Record<string, SalesDay>,
  date: string,
  sale: { revenueCents: number; packageId: string; units: number; discountPct: number | null },
): void {
  const day = (days[date] ??= { revenueCents: 0, packs: {} });
  day.revenueCents += sale.revenueCents;
  if (sale.discountPct === null || sale.units <= 0) return;
  const pack = (day.packs[sale.packageId] ??= {});
  pack[sale.discountPct] = (pack[sale.discountPct] ?? 0) + sale.units;
}

/** Discount shown by a pair of prices, or null for a free or unpriced line. */
export function discountFromPrices(base: number, sale: number): number | null {
  if (!(base > 0) || !Number.isFinite(sale)) return null;
  return Math.max(0, Math.round((1 - sale / base) * 100));
}
