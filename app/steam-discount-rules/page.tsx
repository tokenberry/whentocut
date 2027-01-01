import Link from "next/link";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata(
  "/steam-discount-rules",
  "Steam discount rules: cooldowns, limits and wishlist emails",
  "How Steam discounts work for developers: the 30-day cooldown, what seasonal sales are exempt from, launch discount limits, and the 20% wishlist email threshold.",
);

export default function DiscountRules() {
  return (
    <article className="container prose">
      <h1>Steam discount rules in plain English</h1>
      <p className="lede">
        After one discount ends, you wait 30 days before the next. Seasonal sales are the exception. A standard
        discount can be 10% to 95% off and last 1 to 14 days.
      </p>

      <h2>The three cooldowns</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">What happened</th>
            <th scope="col">You wait</th>
            <th scope="col">Exception</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>A discount ended</td>
            <td>30 days</td>
            <td>Seasonal sales</td>
          </tr>
          <tr>
            <td>Your game was released, in Early Access or in full</td>
            <td>30 days</td>
            <td>A launch discount set up before release</td>
          </tr>
          <tr>
            <td>You raised the price in any currency</td>
            <td>30 days</td>
            <td>None</td>
          </tr>
        </tbody>
      </table>
      <p>Lowering your base price doesn&apos;t start a cooldown.</p>

      <h2>How seasonal sales are different</h2>
      <p>
        You can join the Spring, Summer, Autumn and Winter sales even within 30 days of another discount. Enter the
        discount for the seasonal sale itself. A custom discount set for the same dates doesn&apos;t get the
        exemption. See the <Link href="/steam-sale-dates">2027 Steam sale dates</Link>.
      </p>

      <h2>Launch discounts</h2>
      <p>
        A launch discount is 10% to 40% off for 7 to 14 days, and you have to set it up before you release. Valve
        suggests around 10% to 15%.
      </p>

      <h2>Why 20% matters</h2>
      <p>
        A discount of 20% or more makes Steam email the players who wishlisted your game. Below 20%, no email goes
        out. That&apos;s why WhenToCut starts its suggestions at 20%.
      </p>

      <h2>Price changes during a discount</h2>
      <p>
        You can&apos;t change your base price while a discount is running or scheduled. If you plan to raise it, do it
        more than 30 days before the next sale you want to join.
      </p>

      <h2>Apply this to your game</h2>
      <p>
        <Link href="/">Paste your store link</Link> and WhenToCut will suggest when to discount and how deep to go.
      </p>
      <p className="source">
        Source: <a href="https://partner.steamgames.com/doc/marketing/discounts">Steamworks discounting documentation</a>,
        checked Jan 1, 2027. Valve&apos;s page is the final word if the two ever differ.
      </p>
    </article>
  );
}
