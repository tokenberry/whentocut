import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { untrackGame } from "./actions";
import { FREE_TRACK_LIMIT, proOnSale } from "@/lib/plan";
import ConnectSteamForm from "./ConnectSteamForm";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Account({
  searchParams,
}: {
  searchParams: Promise<{ upgraded?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");
  const { upgraded } = await searchParams;

  const [games, credential] = await Promise.all([
    prisma.trackedGame.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.partnerCredential.findUnique({ where: { userId: session.user.id } }),
  ]);

  const isPro = session.user.plan === "PRO";
  const checkoutHref =
    `/api/polar/checkout?products=${process.env.POLAR_PRODUCT_ID}` +
    `&customerExternalId=${session.user.id}` +
    `&customerEmail=${encodeURIComponent(session.user.email ?? "")}`;

  return (
    <div className="container">
      <h1>Your account</h1>
      <p className="muted">
        {session.user.email} ·{" "}
        <span className={`badge ${isPro ? "schedule_for_sale" : "hold"}`}>
          {isPro ? "PRO" : "FREE"}
        </span>
      </p>

      <div className="panel">
        <h2>Tracked games</h2>
        {games.length === 0 ? (
          <p className="muted">
            No games yet. Open a <Link href="/">game&apos;s dashboard</Link> and hit
            “Track this game”.
          </p>
        ) : (
          <ul className="list">
            {games.map((g) => (
              <li key={g.id}>
                <Link href={`/dashboard/${g.appid}`}>{g.name}</Link>
                <form action={untrackGame.bind(null, g.appid)}>
                  <button className="link-btn" type="submit">Untrack</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        {upgraded === "1" && (
          <p className="sale-yes" style={{ marginTop: 12 }}>
            ✓ Thanks for subscribing! Your Pro features unlock as soon as the payment
            confirms (usually seconds).
          </p>
        )}
        {!isPro && (
          <div style={{ marginTop: 12 }}>
            {proOnSale() ? (
              <>
                <p className="muted">
                  The free plan tracks {FREE_TRACK_LIMIT} game. Pro tracks as many as you like and emails you alerts.
                </p>
                <a href={checkoutHref} className="btn">
                  Upgrade to Pro for $9.99 a month
                </a>
              </>
            ) : (
              <p className="muted">
                The free plan tracks {FREE_TRACK_LIMIT} game. Pro is coming soon, with unlimited tracked games and
                email alerts.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Steamworks data</h2>
        <ConnectSteamForm connected={Boolean(credential)} />
      </div>
    </div>
  );
}
