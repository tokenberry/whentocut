"use client";

import { ChangeEvent, useMemo, useState } from "react";
import SaleReportTable from "@/app/components/SaleReportTable";
import { buildReportCard, SaleReport } from "@/lib/saleReport/build";
import { FileError, GameIdentity, parseSteamFile } from "@/lib/saleReport/csv";
import { addDays, mergeSeries, SalesSeries, WishlistSeries } from "@/lib/saleReport/data";
import type { HistoryRange, HistoryStretch } from "@/lib/saleReport/fromKey";
import { formatDate } from "@/lib/format";

const STRETCH = 30;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? "The report didn't load. Try again in a few minutes.");
  return data as T;
}

interface Loaded {
  sales: SalesSeries[];
  wishlist: WishlistSeries[];
  notices: string[];
}
const NOTHING: Loaded = { sales: [], wishlist: [], notices: [] };

/** Made-up figures, shown until the developer adds their own. */
const EXAMPLE: SaleReport[] = [
  {
    start: "2026-10-01", end: "2026-10-08", days: 8, discountPct: 50, ongoing: false, startUnknown: false,
    revenuePerDay: 41_200, revenuePerDayBefore: 9_600, revenueChangePct: 329, noComparison: null, beforeDays: 8,
    wishlist: { adds: 1450, deletes: 310, purchases: 620, net: 520, atStart: 8300, atEnd: 8820, conversionPct: 7.5, usualConversionPct: 0.4 },
  },
  {
    start: "2026-06-25", end: "2026-07-09", days: 15, discountPct: 40, ongoing: false, startUnknown: false,
    revenuePerDay: 30_100, revenuePerDayBefore: 10_400, revenueChangePct: 189, noComparison: null, beforeDays: 15,
    wishlist: { adds: 420, deletes: 260, purchases: 395, net: -235, atStart: 8610, atEnd: 8375, conversionPct: 4.6, usualConversionPct: 0.7 },
  },
];

export default function SaleReportLoader({
  appid,
  game,
  releaseDate,
  hasKey,
}: {
  appid: number;
  game: GameIdentity;
  releaseDate: string | null;
  hasKey: boolean;
}) {
  const [data, setData] = useState<Loaded>(NOTHING);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const sales = useMemo(() => mergeSeries(data.sales), [data.sales]);
  const wishlist = useMemo(() => mergeSeries(data.wishlist), [data.wishlist]);
  const card = useMemo(
    () => sales && buildReportCard(sales, wishlist, { storePackages: game.packageIds, releaseDate }),
    [sales, wishlist, game.packageIds, releaseDate],
  );

  async function addFiles(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const files = [...(input.files ?? [])];
    if (!files.length) return;
    setBusy("Reading your files…");
    const next: Loaded = { sales: [...data.sales], wishlist: [...data.wishlist], notices: [...data.notices] };
    const problems: string[] = [];
    for (const file of files) {
      try {
        const parsed = parseSteamFile(await file.text(), game);
        // Newest first, so a fresh download wins over an older one for the same days.
        if (parsed.kind === "sales") next.sales.unshift(parsed.data);
        else next.wishlist.unshift(parsed.data);
        if (parsed.notice && !next.notices.includes(parsed.notice)) next.notices.push(parsed.notice);
      } catch (err) {
        problems.push(`${file.name}: ${err instanceof FileError ? err.message : "This file couldn't be read."}`);
      }
    }
    input.value = ""; // so the same file can be picked again
    setData(next);
    setErrors(problems);
    setBusy(null);
  }

  async function loadFromKey() {
    setErrors([]);
    setBusy("Asking Steam which dates it has…");
    try {
      const url = `/api/sale-report/${appid}`;
      const range = await getJson<HistoryRange>(url);
      const stretches: { from: string; to: string }[] = [];
      for (let from = range.wishlistFrom; from <= range.to; from = addDays(from, STRETCH)) {
        const end = addDays(from, STRETCH - 1);
        stretches.push({ from, to: end < range.to ? end : range.to });
      }
      const next: Loaded = { sales: [], wishlist: [], notices: [] };
      let unmatched = false;
      for (const [i, s] of stretches.entries()) {
        setBusy(`Reading your history from Steam: ${Math.round((i / stretches.length) * 100)}%. Keep this page open.`);
        const withSales = s.to >= range.salesFrom;
        const ask = `${url}?from=${s.from}&to=${s.to}${withSales ? "&sales=1" : ""}`;
        const part = await getJson<HistoryStretch>(ask).catch(() => getJson<HistoryStretch>(ask)); // one retry
        if (part.sales) next.sales.push(part.sales);
        if (part.wishlist) next.wishlist.push(part.wishlist);
        unmatched ||= part.hasUnmatchedSales;
      }
      if (unmatched)
        next.notices.push(
          "Some sales on your account name no game in Steam's data and aren't counted here. Steam support can set the primary app for those packages.",
        );
      setData(next);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : "The report didn't load. Try again in a few minutes."]);
    } finally {
      setBusy(null);
    }
  }

  const empty = !data.sales.length && !data.wishlist.length;
  return (
    <>
      <section className="panel">
        <h2>Add your Steam files</h2>
        <p>
          Your files are read in this browser and never sent to WhenToCut. Closing the page clears them.
        </p>
        <ol className="steps">
          <li>
            Sign in to{" "}
            <a href="https://partner.steampowered.com/" target="_blank" rel="noreferrer">
              Steam&apos;s sales reports
            </a>
            .
          </li>
          <li>
            <strong>Sales:</strong> choose dates that start at least a month before your first sale, then click “view
            as .csv” next to the dates.
          </li>
          <li>
            <strong>Wishlists:</strong> open your game&apos;s Wishlists report, choose all history, and download the CSV
            under “Wishlist Action Summary”.
          </li>
        </ol>
        <label className="btn file">
          Choose files
          <input type="file" accept=".csv,text/csv" multiple disabled={busy !== null} onChange={addFiles} />
        </label>
        {hasKey && (
          <div className="from-key">
            <p>
              Or use your connected Steamworks key. It covers sales from the last three years. Steam sends one day at a
              time, so this can take several minutes.
            </p>
            <button type="button" onClick={loadFromKey} disabled={busy !== null}>
              Load from Steam
            </button>
          </div>
        )}
        <div role="status">{busy && <p className="muted">{busy}</p>}</div>
        {errors.map((e) => (
          <p className="error" role="alert" key={e}>
            {e}
          </p>
        ))}
      </section>

      <section className="panel">
        {empty ? (
          <>
            <h2>Example with made-up numbers</h2>
            <SaleReportTable sales={EXAMPLE} />
          </>
        ) : (
          <>
            <h2>Your past sales</h2>
            {data.notices.map((n) => (
              <p key={n}>{n}</p>
            ))}
            {!sales && <p>Wishlist file added. Now add the sales file, which shows when your sales ran.</p>}
            {sales && !wishlist && <p>Sales file added. Add the wishlist file to fill in the wishlist columns.</p>}
            {sales && (
              <p className="muted">
                Sales data from {formatDate(sales.from)} to {formatDate(sales.to)}
                {sales.missing.length > 0 && `, with ${sales.missing.length} days missing`}.
                {wishlist && ` Wishlist data from ${formatDate(wishlist.from)} to ${formatDate(wishlist.to)}.`}
              </p>
            )}
            {wishlist && card && !card.hasWishlistTotal && (
              <p>
                Conversion can&apos;t be worked out because this wishlist data doesn&apos;t cover the game&apos;s whole
                history. Steam only reports daily changes, so the total needs every day since the first wishlist.
              </p>
            )}
            {card &&
              (card.sales.length ? (
                <SaleReportTable sales={card.sales} />
              ) : (
                <p>No discounts found in these dates. A sale needs at least three copies sold at 10% off or more.</p>
              ))}
            <button
              type="button"
              className="link-btn clear"
              disabled={busy !== null}
              onClick={() => {
                setData(NOTHING);
                setErrors([]);
              }}
            >
              Clear this data
            </button>
          </>
        )}
      </section>
    </>
  );
}
