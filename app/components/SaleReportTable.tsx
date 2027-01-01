import { NoComparison, SaleReport } from "@/lib/saleReport/build";
import { formatRange } from "@/lib/format";

const WHY: Record<NoComparison, string> = {
  "data-starts": "No earlier days in your data to compare",
  launch: "Too soon after launch to compare",
  "previous-sale": "Too soon after the sale before it to compare",
};

const count = (n: number) => Math.round(n).toLocaleString("en-US");
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${count(Math.abs(n))}`;
const pct = (n: number) => `${n.toFixed(1)}%`;
const usd = (cents: number) => (cents < 0 ? "−$" : "$") + count(Math.abs(cents) / 100);

/** One row per past sale. Figures only: what they mean for the next discount is the developer's call. */
export default function SaleReportTable({ sales }: { sales: SaleReport[] }) {
  return (
    <table className="report">
      <thead>
        <tr>
          <th scope="col">Sale</th>
          <th scope="col">Wishlist conversion</th>
          <th scope="col">Wishlists gained or lost</th>
          <th scope="col">Revenue per day</th>
        </tr>
      </thead>
      <tbody>
        {sales.map((s) => {
          const w = s.wishlist;
          return (
            <tr key={`${s.start}-${s.discountPct}`}>
              <th scope="row">
                <span className="pct pct-sm">-{s.discountPct}%</span> {formatRange(s.start, s.end)}
                <small>
                  {s.days} {s.days === 1 ? "day" : "days"}
                  {s.ongoing && ", may still be running"}
                  {s.startUnknown && ", may have started before your data"}
                </small>
              </th>
              <td data-label="Wishlist conversion">
                <strong>{w && w.conversionPct !== null ? pct(w.conversionPct) : "—"}</strong>
                <small>
                  {!w
                    ? "No wishlist data for these days"
                    : w.conversionPct === null
                      ? `${count(w.purchases)} bought from a wishlist`
                      : `${count(w.purchases)} of ${count(w.atStart!)} bought`}
                  {w && w.usualConversionPct !== null && `. Usual for ${s.days} days: ${pct(w.usualConversionPct)}`}
                </small>
              </td>
              <td data-label="Wishlists gained or lost">
                <strong>{w ? signed(w.net) : "—"}</strong>
                {w && (
                  <small>
                    {w.atStart !== null && w.atEnd !== null && `From ${count(w.atStart)} to ${count(w.atEnd)}. `}
                    {count(w.adds)} added, {count(w.deletes)} removed, {count(w.purchases)} bought
                  </small>
                )}
              </td>
              <td data-label="Revenue per day">
                <strong>{usd(s.revenuePerDay)}</strong>
                <small>
                  {s.noComparison
                    ? WHY[s.noComparison]
                    : `${s.revenueChangePct !== null ? `${signed(s.revenueChangePct)}% against ` : "Against "}${usd(s.revenuePerDayBefore!)} in the ${s.beforeDays} days before`}
                </small>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
