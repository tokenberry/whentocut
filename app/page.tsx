import Link from "next/link";
import AnalyzeForm from "./components/AnalyzeForm";
import RecommendationCard from "./components/RecommendationCard";
import SaleTimeline from "./components/SaleTimeline";
import { recommend } from "@/lib/recommendation/engine";
import { activeSale, daysUntil, nextSeasonalSale } from "@/lib/salesCalendar";
import { formatDate, formatRange } from "@/lib/format";
import { EXAMPLES, pageMetadata, SITE_NAME, SITE_URL } from "@/lib/site";

const DESCRIPTION =
  "Free Steam discount advisor for indie developers. Paste your store link to see when to discount, how deep to go, and which Steam sale to aim for.";

export const metadata = {
  ...pageMetadata("/", "When to discount your Steam game, and by how much", DESCRIPTION),
  title: { absolute: "When to discount your Steam game, and by how much | WhenToCut" },
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE_NAME,
  url: SITE_URL,
  description: DESCRIPTION,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function Home() {
  const now = new Date();
  const live = activeSale(now);
  const next = nextSeasonalSale(now);
  const days = next ? daysUntil(next.start, now) : 0;
  const example = recommend({
    currentPriceCents: 1999,
    basePriceCents: 1999,
    currentDiscountPct: 0,
    releaseDate: new Date(now.getTime() - 400 * 86_400_000).toISOString().slice(0, 10),
    lastDiscountEndedAt: null,
    lastPriceIncreaseAt: null,
    priorDiscountCount: 0,
    playerTrend: null,
    rivalsOnSaleFraction: 0.67,
    wishlistCount: null,
    recentWishlistAdds: null,
    now,
  });

  return (
    <div className="container">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />

      <section className="hero">
        <h1>When to discount your Steam game, and by how much</h1>
        <p className="lede">
          WhenToCut reads your game&apos;s price, its rivals and Steam&apos;s sale calendar, then tells you whether
          to cut now, wait or hold. Free, no account needed.
        </p>
        <AnalyzeForm />
        <p className="examples">
          Or see one:{" "}
          {EXAMPLES.map((e) => (
            <Link key={e.appid} href={`/dashboard/${e.appid}`} prefetch={false}>
              {e.name}
            </Link>
          ))}
        </p>
      </section>

      <section>
        <h2>
          {live
            ? `The Steam ${live.name} is live until ${formatDate(live.end)}`
            : next
              ? `The next seasonal sale is in ${days} ${days === 1 ? "day" : "days"}`
              : "Valve hasn't announced the next seasonal sale"}
        </h2>
        <SaleTimeline now={now} />
        <p>
          {next && (
            <>
              {live ? "Next up: the " : "The "}
              {next.name} runs {formatRange(next.start, next.end)}.{" "}
            </>
          )}
          <Link href="/steam-sale-dates">See all Steam sale dates</Link>
        </p>
      </section>

      <section className="split">
        <div>
          <h2>What you get back</h2>
          <p>
            One clear call with the reasons behind it. This example is a $19.99 game released 400 days ago that has
            never been discounted, with two thirds of its rivals on sale.
          </p>
          <p>Connect a Steamworks key to also see your own last 30 days of sales and wishlists next to the advice.</p>
          <p>
            If it&apos;s your game, the report card on its page shows what each past sale did to your wishlists and
            revenue, from files you download from Steam.
          </p>
        </div>
        <RecommendationCard rec={example} basePriceCents={1999} currency="USD" heading="h3" />
      </section>

      <section>
        <h2>What it checks</h2>
        <dl className="checks">
          <div>
            <dt>Time since release</dt>
            <dd>It advises full price for the first 90 days, while launch interest is highest.</dd>
          </div>
          <div>
            <dt>Steam&apos;s sale calendar</dt>
            <dd>Seasonal sales bring the most shoppers, and they&apos;re exempt from the 30-day discount cooldown.</dd>
          </div>
          <div>
            <dt>Your rivals</dt>
            <dd>It finds games that share your main tags and checks how many are discounted today.</dd>
          </div>
          <div>
            <dt>Discount depth</dt>
            <dd>It starts at 20%, the lowest cut that triggers Steam&apos;s wishlist emails, and goes deeper with each past discount you tell it about.</dd>
          </div>
        </dl>
        <p>
          New to this? Read <Link href="/steam-discount-rules">Steam&apos;s discount rules in plain English</Link>.
        </p>
      </section>
    </div>
  );
}
