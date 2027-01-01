import { STEAM_FESTS, STEAM_SALES } from "@/lib/salesCalendar";
import { formatRange } from "@/lib/format";

const MONTHS = 7;

/** Seven-month strip from the current month: seasonal sales as blocks, fests as thin marks. */
export default function SaleTimeline({ now }: { now: Date }) {
  const from = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const to = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + MONTHS, 1);
  const at = (t: number) => ((Math.min(Math.max(t, from), to) - from) / (to - from)) * 100;
  const span = (e: { start: string; end: string }) => {
    const left = at(Date.parse(e.start));
    return { left: `${left}%`, width: `${at(Date.parse(e.end)) - left}%` };
  };
  const visible = (e: { start: string; end: string }) => Date.parse(e.end) > from && Date.parse(e.start) < to;
  const sales = STEAM_SALES.filter(visible);

  return (
    <div
      className="timeline"
      role="img"
      aria-label={`Steam seasonal sales: ${sales.map((s) => `${s.name}, ${formatRange(s.start, s.end)}`).join("; ") || "no dates announced"}`}
    >
      <div className="rail">
        {STEAM_FESTS.filter(visible).map((f) => (
          <span key={f.name} className="fest" style={span(f)} title={`${f.name}: ${formatRange(f.start, f.end)}`} />
        ))}
        {sales.map((s) => (
          <span key={s.name} className="sale" style={span(s)} title={`${s.name}: ${formatRange(s.start, s.end)}`} />
        ))}
        <span className="today" style={{ left: `${at(now.getTime())}%` }} />
      </div>
      <div className="months">
        {Array.from({ length: MONTHS }, (_, i) => {
          const t = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1);
          return (
            <span key={t} style={{ left: `${at(t)}%` }}>
              {new Date(t).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })}
            </span>
          );
        })}
      </div>
      <div className="key">
        <span className="k-sale">Seasonal sale</span>
        <span className="k-fest">Themed fest</span>
        <span className="k-today">Today</span>
      </div>
    </div>
  );
}
