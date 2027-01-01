import Link from "next/link";
import SaleTimeline from "../components/SaleTimeline";
import { daysUntil, SALES_LAST_CHECKED, STEAM_FESTS, STEAM_SALES } from "@/lib/salesCalendar";
import { formatDate, formatRange } from "@/lib/format";
import { pageMetadata } from "@/lib/site";

export const dynamic = "force-dynamic"; // statuses depend on today's date

export const metadata = pageMetadata(
  "/steam-sale-dates",
  "Steam sale dates 2027 for developers",
  "Steam's 2027 seasonal sale and fest dates for developers: Spring Sale March 18 to 25, Summer Sale June 24 to July 8, plus every themed fest announced so far.",
);

function status(e: { start: string; end: string }, now: Date): string {
  const until = daysUntil(e.start, now);
  if (until > 0) return `In ${until} ${until === 1 ? "day" : "days"}`;
  return now.toISOString().slice(0, 10) <= e.end ? "On now" : "Ended";
}

function EventTable({ events, now }: { events: { name: string; start: string; end: string }[]; now: Date }) {
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Event</th>
          <th scope="col">Dates</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        {events.map((e) => {
          const s = status(e, now);
          return (
            <tr key={e.name} className={s === "Ended" ? "ended" : undefined}>
              <td>{e.name}</td>
              <td>{formatRange(e.start, e.end)}</td>
              <td className={s === "On now" ? "sale-yes" : undefined}>{s}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function SaleDates() {
  const now = new Date();
  return (
    <article className="container prose">
      <h1>Steam sale dates for developers, 2027</h1>
      <p className="lede">
        Steam runs four seasonal sales a year. For 2027, Valve has dated the Spring Sale (March 18 to 25) and the
        Summer Sale (June 24 to July 8).
      </p>
      <SaleTimeline now={now} />

      <h2>Seasonal sales</h2>
      <p>
        Any released game can join. Seasonal sales are exempt from the 30-day discount cooldown, so you can take part
        even if you ran a discount last week. The cooldowns after release and after a price increase still apply.
      </p>
      <EventTable events={STEAM_SALES} now={now} />
      <p>Valve hasn&apos;t published the Autumn Sale 2027 or Winter Sale 2027 dates yet.</p>

      <h2>Themed fests and Next Fest</h2>
      <p>
        Fests are open only to games that fit the theme. Next Fest is for demos of unreleased games. Valve cancelled
        the February 2027 Next Fest, so June is the first of the year.
      </p>
      <EventTable events={STEAM_FESTS} now={now} />

      <h2>Which sale should your game join?</h2>
      <p>
        <Link href="/">Check your game</Link> to see whether to join the next sale and how deep to go, or read{" "}
        <Link href="/steam-discount-rules">how Steam&apos;s discount rules work</Link>.
      </p>
      <p className="source">
        Source:{" "}
        <a href="https://partner.steamgames.com/doc/marketing/upcoming_events">Steamworks upcoming events</a>, checked{" "}
        {formatDate(SALES_LAST_CHECKED)}. Valve can change dates, so confirm in Steamworks before you plan around one.
      </p>
    </article>
  );
}
