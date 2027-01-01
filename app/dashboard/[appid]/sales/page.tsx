import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { fetchGameCore } from "@/lib/steam/storeClient";
import SaleReportLoader from "./SaleReportLoader";

export const metadata: Metadata = { title: "Past sales report card", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Holds no private figures itself: they are added in the browser or fetched with the user's own key. */
export default async function PastSales({ params }: { params: Promise<{ appid: string }> }) {
  const appid = Number((await params).appid);
  if (!Number.isInteger(appid) || appid <= 0) notFound();
  const core = await fetchGameCore(appid).catch(() => undefined);
  if (core === null) notFound();
  if (!core) {
    return (
      <div className="container">
        <h1>Steam&apos;s data didn&apos;t load</h1>
        <p className="lede">Steam may be busy. Wait a minute, then reload this page.</p>
      </div>
    );
  }

  const userId = (await auth())?.user?.id;
  const hasKey = userId
    ? (await prisma.partnerCredential.count({ where: { userId } })) > 0
    : false;

  return (
    <div className="container">
      <p>
        <Link href={`/dashboard/${appid}`}>Back to {core.name}</Link>
      </p>
      <h1>Past sales report card</h1>
      <p className="lede">
        See what each discount on {core.name} did to your wishlists and revenue. It needs your own Steam data, because
        Steam doesn&apos;t publish it.
      </p>

      <SaleReportLoader
        appid={appid}
        game={{ name: core.name, packageIds: core.packageIds }}
        releaseDate={core.releaseDate}
        hasKey={hasKey}
      />

      <section className="panel">
        <h2>How the numbers work</h2>
        <dl className="checks">
          <div>
            <dt>Wishlist conversion</dt>
            <dd>
              Copies bought from a wishlist during the sale, as a share of the wishlists you had when it started. “Usual”
              is the same share on the full-price days before, scaled to the same number of days.
            </dd>
          </div>
          <div>
            <dt>Wishlists gained or lost</dt>
            <dd>
              Wishlists added, minus removed, minus bought. Gifts aren&apos;t subtracted, because Steam doesn&apos;t say
              whether they are already counted, so the total can differ slightly from Steam&apos;s.
            </dd>
          </div>
          <div>
            <dt>Revenue per day</dt>
            <dd>
              After refunds and tax, before Steam&apos;s share, in US dollars. It is compared with the same number of
              full-price days before the sale, from 7 up to 28.
            </dd>
          </div>
          <div>
            <dt>Sale dates</dt>
            <dd>
              Worked out from the days your copies sold at a discount. The first and last day usually mix both prices,
              because Steam changes prices at 10am Pacific.
            </dd>
          </div>
        </dl>
        <p className="muted">
          A rise during a sale isn&apos;t all down to the discount. Store featuring and updates often land on the same
          days.
        </p>
      </section>
    </div>
  );
}
