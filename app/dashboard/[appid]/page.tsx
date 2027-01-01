import type { Metadata } from "next";
import Link from "next/link";
import { buildSnapshot } from "@/lib/steam/aggregate";
import { getPartnerStatsForApp } from "@/lib/steam/partnerData";
import { PartnerStats } from "@/lib/steam/partnerClient";
import { inputFromSnapshot } from "@/lib/recommendation/fromSnapshot";
import { parsePastDiscounts } from "@/lib/recommendation/pastDiscounts";
import { recommend } from "@/lib/recommendation/engine";
import { Recommendation } from "@/lib/recommendation/types";
import { GameSnapshot } from "@/lib/steam/types";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { trackGame, untrackGame } from "@/app/account/actions";
import { proOnSale } from "@/lib/plan";
import RecommendationCard from "@/app/components/RecommendationCard";
import PastDiscountsForm from "@/app/components/PastDiscountsForm";
import AnalyzeForm from "@/app/components/AnalyzeForm";
import { fetchGameCore } from "@/lib/steam/storeClient";
import { definingTags } from "@/lib/steam/rivalSearch";
import { formatDate, formatPrice } from "@/lib/format";
import { EXAMPLES, pageMetadata } from "@/lib/site";

export const dynamic = "force-dynamic"; // always reflect live Steam data

export async function generateMetadata({
  params,
}: {
  params: Promise<{ appid: string }>;
}): Promise<Metadata> {
  const appid = Number((await params).appid);
  const example = EXAMPLES.find((e) => e.appid === appid);
  const core =
    Number.isInteger(appid) && appid > 0 ? await fetchGameCore(appid).catch(() => null) : null;
  // An example page stays indexable when Steam is briefly down, or it could drop out of search.
  const name = core?.name ?? example?.name;
  if (!name) return { title: "Game not found", robots: { index: false } };
  return {
    ...pageMetadata(
      `/dashboard/${appid}`,
      `${name}: discount advice and rival prices`,
      `Should ${name} be discounted on Steam right now? See the suggested timing and depth, current price, player numbers and rival discounts.`,
    ),
    ...(example ? {} : { robots: { index: false, follow: false } }),
  };
}

/** Why there is no discount advice to give, or null when there is. */
function noAdviceReason({ core }: GameSnapshot): string | null {
  if (core.isFree) return "This game is free to play, so there is no price to discount.";
  if (core.releaseDate === null)
    return "Steam doesn't list a release date for this game yet. Advice starts once it's out.";
  if (core.currentPriceCents === null) return "Steam doesn't list a price for this game in the US store.";
  return null;
}

export default async function Dashboard({
  params,
  searchParams,
}: {
  params: Promise<{ appid: string }>;
  searchParams: Promise<{ limit?: string; past?: string; ended?: string }>;
}) {
  const { appid: raw } = await params;
  const { limit, past: pastRaw, ended } = await searchParams;
  const past = parsePastDiscounts(pastRaw, ended);
  const appid = Number(raw);

  if (!Number.isInteger(appid) || appid <= 0) {
    return <Problem title="That isn't a Steam app ID" />;
  }

  const session = await auth();
  const userId = session?.user?.id ?? null;

  let snapshot: GameSnapshot | null = null;
  let rec: Recommendation | null = null;
  let partner: PartnerStats | null = null;
  let error = false;

  try {
    snapshot = await buildSnapshot(appid);
    if (snapshot) {
      partner = await getPartnerStatsForApp(appid, userId);
      rec = recommend(inputFromSnapshot(snapshot, partner, past));
    }
  } catch (e) {
    console.error(`Dashboard ${appid} failed to load`, e);
    error = true;
  }

  if (error)
    return <Problem title="Steam's data didn't load" detail="Steam may be busy. Wait a minute, then reload this page." />;
  if (!snapshot || !rec)
    return <Problem title={`No Steam game has app ID ${appid}`} detail="Check the number in your store page link." />;

  const isTracked = userId
    ? Boolean(
        await prisma.trackedGame.findUnique({
          where: { userId_appid: { userId, appid } },
        }),
      )
    : false;

  const { core, stats, rivals } = snapshot;
  const noAdvice = noAdviceReason(snapshot);

  return (
    <Shell>
      <div className="game-head">
        {core.headerImage && (
          // eslint-disable-next-line @next/next/no-img-element -- already sized by Steam's CDN
          <img src={core.headerImage} alt="" width={460} height={215} />
        )}
        <div>
          <h1>{core.name}</h1>
          <p className="muted">
            {core.genres.length > 0 && <>{core.genres.join(", ")} · </>}
            <a href={`https://store.steampowered.com/app/${core.appid}`} target="_blank" rel="noreferrer">
              View on Steam
            </a>
          </p>
      {/* Track control */}
      <div className="track">
        {!userId ? (
          <Link href="/signin" className="link-btn">
            Sign in to track this game
          </Link>
        ) : isTracked ? (
          <form action={untrackGame.bind(null, core.appid)}>
            <button className="link-btn" type="submit">Stop tracking</button>
          </form>
        ) : (
          <form action={trackGame.bind(null, core.appid, core.name)}>
            <button type="submit">Track this game</button>
          </form>
        )}
        {limit === "1" && (
          <p className="error" style={{ marginTop: 8 }}>
            {proOnSale() ? (
              <>
                The free plan tracks 1 game. <Link href="/account">Upgrade to Pro</Link> to track more.
              </>
            ) : (
              <>
                The free plan tracks 1 game. To track this one, stop tracking the other on{" "}
                <Link href="/account">your account</Link>. Unlimited tracking is coming soon with Pro.
              </>
            )}
          </p>
        )}
      </div>

        </div>
      </div>

      {noAdvice ? (
        <section className="rec">
          <h2 className="rec-action">No advice for this one</h2>
          <p>{noAdvice}</p>
        </section>
      ) : (
        <RecommendationCard
          rec={rec}
          basePriceCents={core.basePriceCents}
          currency={core.currency}
          currentDiscountPct={core.currentDiscountPct}
        />
      )}

      {!noAdvice && core.currentDiscountPct === 0 && <PastDiscountsForm past={past} />}

      {/* Current state */}
      <section className="panel">
        <h2>Current state</h2>
        <div className="stat-grid">
          <Stat label="Price" value={formatPrice(core.currentPriceCents, core.currency)} />
          <Stat
            label="Base price"
            value={formatPrice(core.basePriceCents, core.currency)}
          />
          <Stat
            label="Live discount"
            value={core.currentDiscountPct > 0 ? `${core.currentDiscountPct}%` : "None"}
          />
          <Stat label="Released" value={core.releaseDate ? formatDate(core.releaseDate) : "—"} />
          <Stat
            label="Players now"
            value={stats.currentPlayers !== null ? stats.currentPlayers.toLocaleString() : "—"}
          />
          <Stat label="Est. owners" value={stats.ownersRange?.replace(" .. ", " to ") ?? "—"} />
          <Stat
            label="Reviews (+/−)"
            value={
              stats.positiveReviews !== null
                ? `${stats.positiveReviews.toLocaleString()} / ${(stats.negativeReviews ?? 0).toLocaleString()}`
                : "—"
            }
          />
        </div>
      </section>

      {/* Private partner data (only for the signed-in user's own connected key) */}
      {partner?.connected && (
        <section className="panel">
          <h2>Your Steamworks data <span className="badge schedule_for_sale">connected</span></h2>
          <div className="stat-grid">
            <Stat
              label="Units (30d)"
              value={partner.unitsTrailing30d !== null ? partner.unitsTrailing30d.toLocaleString() : "—"}
            />
            <Stat
              label="Net revenue (30d)"
              value={
                partner.revenueTrailing30dCents !== null
                  ? `$${(partner.revenueTrailing30dCents / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}`
                  : "—"
              }
            />
            <Stat
              label="Wishlist adds (30d, net)"
              value={partner.wishlistAdds30d !== null ? partner.wishlistAdds30d.toLocaleString() : "—"}
            />
          </div>
          {partner.hasUnmatchedSales && (
            <p className="muted">
              Some sales on your account aren&apos;t linked to any game in Steam&apos;s data, so they
              aren&apos;t counted here. Steam support can set the primary app for those packages.
            </p>
          )}
        </section>
      )}

      {!noAdvice && (
        <section className="panel">
          <h2>How did your past sales do?</h2>
          <p className="muted">
            If this is your game, add your Steam files to see each sale&apos;s wishlist conversion, wishlists gained or
            lost, and revenue per day.
          </p>
          <Link href={`/dashboard/${core.appid}/sales`} className="btn" prefetch={false} rel="nofollow">
            Open the report card
          </Link>
        </section>
      )}

      {/* Rivals */}
      <section className="panel">
        <h2>Closest rivals</h2>
        {rivals.length > 0 && stats.topTags.length > 0 && (
          <p className="muted">Matched on Steam tags: {definingTags(stats.topTags).slice(0, 3).join(", ")}</p>
        )}
        {rivals.length === 0 ? (
          <p className="muted">No rivals found.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th scope="col">Game</th>
                <th scope="col">Price</th>
                <th scope="col">Discount</th>
              </tr>
            </thead>
            <tbody>
              {rivals.map((r) => (
                <tr key={r.appid}>
                  <td>
                    <Link href={`/dashboard/${r.appid}`} prefetch={false}>{r.name}</Link>
                  </td>
                  <td>{formatPrice(r.currentPriceCents, r.currency)}</td>
                  <td>
                    {r.onSale ? <span className="pct pct-sm">-{r.currentDiscountPct}%</span> : "Full price"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <p className="muted" style={{ fontSize: 13, marginTop: 16 }}>
        Apply the recommendation yourself in the{" "}
        <a href="https://partner.steamgames.com/" target="_blank" rel="noreferrer">
          Steamworks partner portal
        </a>
        . Steam reviews price/discount changes before they go live, so schedule with lead time.
      </p>
    </Shell>
  );
}

function Problem({ title, detail }: { title: string; detail?: string }) {
  return (
    <Shell>
      <h1>{title}</h1>
      {detail && <p className="lede">{detail}</p>}
      <AnalyzeForm />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="container">{children}</div>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
    </div>
  );
}
