import {
  addSale,
  discountFromPrices,
  isDate,
  SalesDay,
  SalesSeries,
  WishlistCounts,
  WishlistSeries,
} from "./data";

/**
 * Reads the two CSV files a developer can download from Steamworks. This runs in the browser, so
 * the files never reach the server.
 *
 * Neither format is documented by Valve. The columns come from exports developers have published
 * (sales: 2014 and 2018; wishlists: 2023), so they are found by name and never by position:
 *   sales:     Date, Bundle(ID#), Product(ID#), Type, Game, Gross Units Sold, Base Price,
 *              Sale Price, Net Steam Sales (USD), ...
 *   wishlists: DateLocal, Game, Adds, Deletes, PurchasesAndActivations, Gifts
 * Above the header sit "sep=," and a title ending in the date range, which matters: days with no
 * activity have no row, and only the title says they are covered.
 */

export type ParsedFile =
  | { kind: "sales"; data: SalesSeries; notice: string | null }
  | { kind: "wishlist"; data: WishlistSeries; notice: string | null };

/** A problem to show the developer as is. */
export class FileError extends Error {}

export interface GameIdentity {
  name: string;
  packageIds: number[];
}

function splitLine(line: string, sep: string): string[] {
  if (!line.includes('"')) return line.split(sep);
  const out: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === sep && !quoted) {
      out.push(cell);
      cell = "";
    } else cell += c;
  }
  out.push(cell);
  return out;
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Game names compared loosely: case, spacing, symbols and HTML escapes differ between reports. */
const gameKey = (s: string) =>
  s.replace(/&[a-z]+;|&#\d+;/gi, "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const num = (s: string | undefined) => Number((s ?? "").replace(/[$,\s]/g, "")) || 0;

const SALES_COLUMNS = ["date", "productid", "grossunitssold", "baseprice", "saleprice", "netsteamsalesusd"];
const WISHLIST_COLUMNS = ["datelocal", "adds", "deletes", "purchasesandactivations"];

export function parseSteamFile(text: string, game: GameIdentity): ParsedFile {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  let sep = ",";
  let range: [string, string] | null = null;
  let header = -1;
  let cols: string[] = [];
  let kind: "sales" | "wishlist" | null = null;
  for (let i = 0; i < Math.min(lines.length, 20) && !kind; i++) {
    const marker = /^"?sep=(.)/.exec(lines[i]);
    if (marker) {
      sep = marker[1];
      continue;
    }
    const title = /(\d{4}-\d{2}-\d{2})\s*(?:-|to)\s*(\d{4}-\d{2}-\d{2})/.exec(lines[i]);
    if (title && isDate(title[1]) && isDate(title[2]) && title[1] <= title[2]) range = [title[1], title[2]];
    cols = splitLine(lines[i], sep).map(plain);
    if (SALES_COLUMNS.every((c) => cols.includes(c))) kind = "sales";
    else if (WISHLIST_COLUMNS.every((c) => cols.includes(c))) kind = "wishlist";
    header = i;
  }
  if (!kind) throw new FileError("This isn't a Steam sales or wishlist file we can read. Use the CSV as Steam gives it.");

  const at = (name: string) => cols.indexOf(name);
  const [iDate, iGame] = [at(kind === "sales" ? "date" : "datelocal"), at("game")];
  const rows: string[][] = [];
  const games = new Map<string, string>();
  for (let i = header + 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const row = splitLine(lines[i], sep);
    row[iDate] = (row[iDate] ?? "").trim().replace(/\//g, "-");
    if (!isDate(row[iDate])) continue; // totals or footers
    rows.push(row);
    const name = (row[iGame] ?? "").trim();
    games.set(gameKey(name), name);
  }
  // A month without one sale is a valid answer, but only if the title says which month.
  if (!rows.length && !range)
    throw new FileError("No dates found in this file. If you opened and saved it in Excel, download it from Steam again.");

  // A sales file can hold every game on the account, so keep only this one's rows.
  const wanted = new Set([gameKey(game.name)]);
  const iProduct = at("productid");
  const packages = new Set(game.packageIds.map(String));
  if (kind === "sales") {
    for (const r of rows) if (packages.has(r[iProduct]?.trim())) wanted.add(gameKey((r[iGame] ?? "").trim()));
  }
  let mine = iGame < 0 ? rows : rows.filter((r) => wanted.has(gameKey((r[iGame] ?? "").trim())));
  let notice: string | null = null;
  if (!mine.length && rows.length) {
    const names = [...games.values()].filter(Boolean);
    if (games.size > 1)
      throw new FileError(`This file has no rows for ${game.name}. It covers ${names.slice(0, 5).join(", ")}${names.length > 5 ? " and others" : ""}.`);
    mine = rows;
    notice = `Steam calls the game in this file “${names[0] ?? "unnamed"}”. Check that it is ${game.name}.`;
  }

  const sorted = mine.map((r) => r[iDate]).sort();
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  // The title can be wider than the data but never narrower; trust the rows if it is.
  const from = range && (!first || range[0] <= first) ? range[0] : first;
  const to = range && (!last || range[1] >= last) ? range[1] : last;

  if (kind === "wishlist") {
    const [a, d, p] = [at("adds"), at("deletes"), at("purchasesandactivations")];
    const days: Record<string, WishlistCounts> = {};
    for (const r of mine) {
      const day = (days[r[iDate]] ??= { adds: 0, deletes: 0, purchases: 0 });
      day.adds += Math.abs(num(r[a]));
      day.deletes += Math.abs(num(r[d]));
      day.purchases += Math.abs(num(r[p]));
    }
    return { kind, notice, data: { from, to, missing: [], days } };
  }

  const [iBundle, iType, iUnits] = [at("bundleid"), at("type"), at("grossunitssold")];
  const [iBase, iSale, iNet] = [at("baseprice"), at("saleprice"), at("netsteamsalesusd")];
  const days: Record<string, SalesDay> = {};
  for (const r of mine) {
    const direct = num(r[iBundle]) <= 0 && plain(r[iType] ?? "") !== "retail";
    addSale(days, r[iDate], {
      revenueCents: Math.round(num(r[iNet]) * 100),
      packageId: r[iProduct].trim(),
      units: num(r[iUnits]),
      discountPct: direct ? discountFromPrices(num(r[iBase]), num(r[iSale])) : null,
    });
  }
  return { kind, notice, data: { from, to, missing: [], days } };
}
