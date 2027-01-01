import Link from "next/link";
import { pageMetadata } from "@/lib/site";
import results from "@/scripts/backtest/results.json";

export const metadata = pageMetadata(
  "/steam-discount-backtest",
  "How deep should a Steam discount go? Data from 187 indie games",
  "Estimated revenue at each discount depth for 187 indie games on Steam in 2019 and 2020, and how WhenToCut's own advice would have done: about even.",
);

const { facts, estimate, bands } = results;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const change = (x: number) => {
  const size = Math.abs(x * 100).toFixed(1);
  return `${size === "0.0" ? "" : x > 0 ? "+" : "−"}${size}%`;
};
const BAND_LABELS = ["Under 35% off", "35% to 54% off", "55% to 70% off", "Over 70% off"];
const SCALE = 240; // right edge of the chart, where 100 is a normal full-price day

const GROUPS = [
  { label: "Under 50% off", ...estimate.history.by_usual_depth["under 50%"] },
  { label: "50% to 69% off", ...estimate.history.by_usual_depth["50-69%"] },
  { label: "70% off or more", ...estimate.history.by_usual_depth["70%+"] },
];
const BIGGEST = [...results.per_game].sort((a, b) => b.reviews_per_month - a.reviews_per_month).slice(0, 10);

export default function Backtest() {
  return (
    <article className="container prose">
      <h1>How deep should a Steam discount go? What {results.games} indie games show</h1>
      <p className="lede">
        Days at under 55% off brought in more estimated revenue than days at over 70% off. We also tested our own advice
        on the same games. It roughly broke even: {change(estimate.history.median_revenue_change)} for the typical game,
        and below zero under less favorable assumptions.
      </p>

      <h2>What we compared</h2>
      <p>
        We took daily Steam prices from April 2019 to August 2020 and replayed WhenToCut over the same dates. It saw only
        what was known on each day. Then we compared its discounts with the ones each developer ran.
      </p>
      <p>
        WhenToCut asks developers how many discounts they have run and when the last one ended, because Steam doesn&apos;t
        publish it. We tested it both ways: with that form filled in, as if each game had followed our advice since
        launch, and with it left blank. Unless we say otherwise, results are for the filled-in version.
      </p>
      <p>
        We drew 600 games at random from the price data, then kept every paid indie game that had been out for at least
        three months and was getting 10 or more reviews a month. That left {results.games}.
      </p>

      <h2>Where deep cuts stop paying</h2>
      <p>
        This is the estimated revenue on a discounted day, where 100 is the same game on a normal full-price day. The line
        through each dot is the 95% range.
      </p>
      <div className="depth-chart">
        {bands.map((b, i) => {
          const value = Math.round(b.revenue * 100);
          const [lo, hi] = b.revenue_ci.map((x) => Math.round(x * 100));
          return (
            <div className="depth-row" key={b.band} title={`${BAND_LABELS[i]}: ${value}, range ${lo} to ${hi}`}>
              <span>{BAND_LABELS[i]}</span>
              <span className="depth-plot" aria-hidden="true">
                <i className="depth-base" style={{ left: `${(100 / SCALE) * 100}%` }} />
                <i className="depth-range" style={{ left: `${(lo / SCALE) * 100}%`, width: `${((hi - lo) / SCALE) * 100}%` }} />
                <i className="depth-dot" style={{ left: `${(value / SCALE) * 100}%` }} />
              </span>
              <span>
                <strong>{value}</strong> <span className="muted">({lo} to {hi})</span>
              </span>
            </div>
          );
        })}
        <p className="muted">The vertical line marks 100, a normal full-price day.</p>
      </div>
      <p>
        Discounts under 55% brought in more than a full-price day. Past 70%, the extra copies no longer clearly made up
        for the lower price: the estimate is below 100, though its range reaches just above it. The ranges for the two
        shallower groups overlap, so this doesn&apos;t show that 20% beats 50%.
      </p>
      <p>
        All of this assumes discount buyers leave reviews as often as other buyers. <a href="#trust">More on that below.</a>
      </p>

      <h2>What developers did, and what we would have said</h2>
      <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">May 2019 to July 2020</th>
            <th scope="col">Developers</th>
            <th scope="col">WhenToCut, form filled in</th>
            <th scope="col">Form left blank</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Seasonal sales joined, out of 5</td>
            <td>{(facts.seasonal_sales_joined * 5).toFixed(1)}</td>
            <td>5</td>
            <td>5</td>
          </tr>
          <tr>
            <td>Discounts outside seasonal sales, per game</td>
            <td>{facts.off_season_discounts_per_game.toFixed(1)}</td>
            <td>0</td>
            <td>0</td>
          </tr>
          <tr>
            <td>Typical seasonal discount</td>
            <td>{pct(facts.median_seasonal_depth_actual)}</td>
            <td>{pct(facts.median_seasonal_depth_history)}</td>
            <td>{pct(facts.median_seasonal_depth_live)}</td>
          </tr>
          <tr>
            <td>Share of days on sale</td>
            <td>{pct(facts.days_discounted_actual)}</td>
            <td>{pct(facts.days_discounted_history)}</td>
            <td>{pct(facts.days_discounted_live)}</td>
          </tr>
        </tbody>
      </table>
      </div>
      <p>
        On timing, most developers already did what we would have said: {pct(facts.joined_all_five)} joined all five
        seasonal sales. The bigger difference is depth.
        {" "}{pct(facts.actual_deeper_than_history)} of those that joined a sale usually cut deeper than we would have suggested.
      </p>

      <h2>Who would have gained, and who would have lost</h2>
      <p>Estimated revenue change over the 15 months from following WhenToCut, grouped by how deep each game usually cut:</p>
      <div className="table-scroll">
        <table>
        <thead>
          <tr>
            <th scope="col">Usual seasonal cut</th>
            <th scope="col">Games</th>
            <th scope="col">Typical change</th>
            <th scope="col">Gained over 2%</th>
            <th scope="col">Lost over 2%</th>
          </tr>
        </thead>
        <tbody>
          {GROUPS.map((g) => (
            <tr key={g.label}>
              <td>{g.label}</td>
              <td>{g.games}</td>
              <td>{change(g.review_rate_1[0])}</td>
              <td>{g.review_rate_1[1]}</td>
              <td>{g.review_rate_1[2]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p>
        Most other games would have done about the same or slightly worse, mainly because WhenToCut skips discounts between seasonal sales. In
        our estimate, those extra discounts were worth running. The other {results.games - GROUPS.reduce((n, g) => n + g.games, 0)} games
        never joined a seasonal sale.
      </p>

      <h2>The ten most-reviewed games in the test</h2>
      <div className="table-scroll">
        <table>
        <thead>
          <tr>
            <th scope="col">Game</th>
            <th scope="col">Seasonal sales</th>
            <th scope="col">Other discounts</th>
            <th scope="col">Usual cut</th>
            <th scope="col">Estimated change</th>
          </tr>
        </thead>
        <tbody>
          {BIGGEST.map((g) => (
            <tr key={g.appid}>
              <td>{g.name}</td>
              <td>{g.joined} of 5</td>
              <td>{g.off}</td>
              <td>{g.depth === null ? "None" : pct(g.depth)}</td>
              <td>{change(g.history)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p>
        These apply the average buyer response to each game&apos;s own prices. They are not those games&apos; real sales,
        and none of these developers took part.
      </p>

      <h2 id="trust">How far to trust this</h2>
      <p>
        Steam doesn&apos;t publish sales, so we used new reviews per month as a stand-in for copies sold. That is the
        weakest part of the test. If people who buy on sale review less often than people who pay full price, we
        undercount sales during discounts, and the result turns against us:
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">If discount buyers leave reviews</th>
            <th scope="col">Typical change, form filled in</th>
            <th scope="col">Form left blank</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>As often as full-price buyers</td>
            <td>
              {change(estimate.history.median_revenue_change)} (95% range {change(estimate.history.ci[0])} to{" "}
              {change(estimate.history.ci[1])})
            </td>
            <td>
              {change(estimate.live.median_revenue_change)} (95% range {change(estimate.live.ci[0])} to{" "}
              {change(estimate.live.ci[1])})
            </td>
          </tr>
          <tr>
            <td>Half as often</td>
            <td>{change(estimate.history.if_discount_buyers_review_half_as_often)}</td>
            <td>{change(estimate.live.if_discount_buyers_review_half_as_often)}</td>
          </tr>
          <tr>
            <td>A quarter as often</td>
            <td>{change(estimate.history.if_discount_buyers_review_a_quarter_as_often)}</td>
            <td>{change(estimate.live.if_discount_buyers_review_a_quarter_as_often)}</td>
          </tr>
        </tbody>
      </table>
      <p>
        There is reason to take the lower rows seriously. One developer{" "}
        <a href="https://gamedeveloper.com/business/how-much-should-i-discount-my-game-">reported about five times normal sales</a>{" "}
        at 20% to 25% off. Our review-based estimate for a 20% cut is only about {results.curve["20"].seasonal_units.toFixed(1)}{" "}
        times.
      </p>
      <ul>
        <li>The price data covers the 2,000 most-played Steam apps of December 2017, so small games are missing.</li>
        <li>It is from 2019 and 2020. Lunar New Year stands in for today&apos;s Spring Sale.</li>
        <li>We didn&apos;t model players who wait for the next sale, or the value of wishlist emails and chart placement.</li>
      </ul>

      <h2>What this says about WhenToCut</h2>
      <p>
        This doesn&apos;t show that WhenToCut raises revenue. Filling in your past discounts moves its suggestion from 20%
        to as much as 50%, which did slightly better here, but the two ranges overlap. What it still lacks is advice on
        discounts between seasonal sales.
      </p>
      <p>The test doesn&apos;t cover the rivals check, because we have no record of which rivals were on sale.</p>

      <h2>What to take from it</h2>
      <ul>
        <li>Join the seasonal sales. Most popular indie games already do.</li>
        <li>Question any cut past 70%. That is where the estimate fell below a full-price day.</li>
        <li>Don&apos;t write off discounts between seasonal sales.</li>
      </ul>
      <p>
        <Link href="/">Check your game</Link>, or read <Link href="/steam-discount-rules">how Steam&apos;s discount rules work</Link>.
      </p>
      <p className="source">
        Prices: Wannigamage, Barlow, Lakshika and Kasmarik,{" "}
        <a href="https://data.mendeley.com/datasets/ycy3sy3vj2/1">Steam Games Dataset</a>, licensed{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. We filtered it and filled gaps of up to three
        days. Reviews, genres and release dates: Steam store, collected Jan 1, 2027. The estimate is a Poisson model of
        monthly reviews with game and month effects. Ranges come from resampling the games 100 times.
      </p>
    </article>
  );
}
