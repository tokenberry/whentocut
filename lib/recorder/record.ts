import type { DailyRecord, Prisma, RecordedAs, RecordedGame } from "@prisma/client";
import { prisma } from "../db";
import { recommend } from "../recommendation/engine";
import { inputFromSnapshot } from "../recommendation/fromSnapshot";
import { ADVICE_VERSION } from "../recommendation/version";
import { pickRivals, RIVAL_CANDIDATES } from "../steam/aggregate";
import { findRivalAppids } from "../steam/rivalSearch";
import { fetchMarketStats } from "../steam/steamSpyClient";
import { fetchGameCore } from "../steam/storeClient";
import { fetchFollowers, SteamBusyError } from "./followers";
import { fetchStoreItems, ITEMS_PER_REQUEST } from "./steamItems";
import starterGames from "./starterGames.json";
import pkg from "../../package.json";

/**
 * Records one day of public Steam data: price, discount, reviews and followers for tracked games,
 * their rivals and a fixed starter set, plus what the tool advised.
 *
 * Every step only fills in what is missing for the day, so it can stop anywhere and run again.
 */

const RIVALS_TTL_MS = 7 * 86_400_000;
/** Same order as the RecordedAs enum. A game moves up this list, never down. */
const PRIORITY: RecordedAs[] = ["TRACKED", "TRACKED_RIVAL", "STARTER", "STARTER_RIVAL"];
const ADVISED: RecordedAs[] = ["TRACKED", "STARTER"];
const WITH_FOLLOWERS: RecordedAs[] = ["TRACKED", "TRACKED_RIVAL", "STARTER"];

export const utcDay = (now: Date) => new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
const isoDay = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
const asDate = (iso: string | null | undefined) => (iso ? new Date(`${iso}T00:00:00Z`) : null);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface RecordOptions {
  now?: () => Date;
  /** Pause between requests, so the job never competes with the site for Steam's limits. */
  gapMs?: number;
  /** The same for follower counts. Steam publishes no limit, and refused one every 10 seconds within minutes. */
  followerGapMs?: number;
  /** Wait after Steam says we ask too often. */
  busyWaitMs?: number;
}

export async function recordDay({
  now = () => new Date(),
  gapMs = 3000,
  followerGapMs = 20_000,
  busyWaitMs = 5 * 60_000,
}: RecordOptions = {}): Promise<void> {
  const day = utcDay(now());
  // Figures read after midnight belong to the next day.
  const dayOver = () => utcDay(now()).getTime() !== day.getTime();

  await addGames();
  await refreshRivals(now, gapMs, dayOver);
  await recordPrices(day, gapMs, dayOver);
  await recordAdvice(day, now());
  await recordFollowers(day, followerGapMs, busyWaitMs, dayOver);
}

async function addGames(): Promise<void> {
  const tracked = await prisma.trackedGame.findMany({ distinct: ["appid"], select: { appid: true } });
  await enroll(tracked.map((g) => g.appid), "TRACKED");
  await enroll(starterGames.map((g) => g.appid), "STARTER");
}

async function enroll(appids: number[], recordedAs: RecordedAs): Promise<void> {
  await prisma.recordedGame.createMany({
    data: appids.map((appid) => ({ appid, recordedAs })),
    skipDuplicates: true,
  });
  await prisma.recordedGame.updateMany({
    where: { appid: { in: appids }, recordedAs: { in: PRIORITY.slice(PRIORITY.indexOf(recordedAs) + 1) } },
    data: { recordedAs },
  });
}

async function refreshRivals(now: () => Date, gapMs: number, dayOver: () => boolean): Promise<void> {
  const due = await prisma.recordedGame.findMany({
    where: {
      recordedAs: { in: ADVISED },
      OR: [{ rivalsSearchedAt: null }, { rivalsSearchedAt: { lt: new Date(now().getTime() - RIVALS_TTL_MS) } }],
    },
    orderBy: { recordedAs: "asc" },
  });
  let failuresInARow = 0;
  for (const game of due) {
    if (dayOver()) return;
    try {
      const { topTags } = await fetchMarketStats(game.appid);
      // Same fallback as the site: a game without tags yet is matched on its genres.
      const tags = topTags.length > 0 ? topTags : ((await fetchGameCore(game.appid))?.genres ?? []);
      const rivalAppids = await findRivalAppids(tags, game.appid, RIVAL_CANDIDATES);
      await enroll(rivalAppids, game.recordedAs === "TRACKED" ? "TRACKED_RIVAL" : "STARTER_RIVAL");
      await prisma.recordedGame.update({
        where: { appid: game.appid },
        data: { rivalAppids, rivalsSearchedAt: now() },
      });
      failuresInARow = 0;
    } catch (e) {
      console.error(`Recorder: rivals for ${game.appid} didn't load`, e);
      // Steam or SteamSpy is down or limiting us. The next attempt picks up from here.
      if (++failuresInARow === 3) return;
    }
    await sleep(gapMs);
  }
}

async function recordPrices(day: Date, gapMs: number, dayOver: () => boolean): Promise<void> {
  const done = await recordedOn(day);
  const games = await prisma.recordedGame.findMany({ select: { appid: true, name: true } });
  const missing = games.filter((g) => !done.has(g.appid));
  const names = new Map(games.map((g) => [g.appid, g.name]));

  for (let i = 0; i < missing.length; i += ITEMS_PER_REQUEST) {
    if (i > 0) await sleep(gapMs);
    const items = await fetchStoreItems(missing.slice(i, i + ITEMS_PER_REQUEST).map((g) => g.appid));
    if (dayOver()) return;
    await prisma.dailyRecord.createMany({
      data: items.map(({ name: _name, releaseDate, ...figures }) => ({
        ...figures,
        day,
        releaseDate: asDate(releaseDate),
      })),
      skipDuplicates: true,
    });
    for (const { appid, name } of items)
      if (names.get(appid) !== name) await prisma.recordedGame.update({ where: { appid }, data: { name } });
  }
}

async function recordedOn(day: Date): Promise<Map<number, DailyRecord>> {
  const records = await prisma.dailyRecord.findMany({ where: { day } });
  return new Map(records.map((r) => [r.appid, r]));
}

async function recordAdvice(day: Date, now: Date): Promise<void> {
  const [records, games, done] = await Promise.all([
    recordedOn(day),
    prisma.recordedGame.findMany({ where: { recordedAs: { in: ADVISED } } }),
    prisma.adviceRecord.findMany({ where: { day }, select: { appid: true } }),
  ]);
  const advised = new Set(done.map((a) => a.appid));
  await prisma.adviceRecord.createMany({
    data: games.flatMap((g) => (advised.has(g.appid) ? [] : (adviceFor(g, records, day, now) ?? []))),
    skipDuplicates: true,
  });
}

/** The advice the site gives from public data. Null for free, unpriced and unreleased games. */
export function adviceFor(
  game: Pick<RecordedGame, "appid" | "rivalAppids" | "rivalsSearchedAt">,
  records: Map<number, DailyRecord>,
  day: Date,
  now: Date,
): Prisma.AdviceRecordCreateManyInput | null {
  const own = records.get(game.appid);
  // Without a rival search the advice would rest on less than the site shows, so wait for one.
  if (!own || own.isFree || own.priceCents === null || !own.releaseDate || !game.rivalsSearchedAt) return null;

  const core = (r: DailyRecord) => ({
    appid: r.appid,
    name: "",
    releaseDate: isoDay(r.releaseDate),
    currentPriceCents: r.priceCents,
    basePriceCents: r.basePriceCents,
    currentDiscountPct: r.discountPct,
    currency: "USD",
    isFree: r.isFree,
    genres: [],
    headerImage: null,
    packageIds: [],
  });
  const rivals = pickRivals(game.rivalAppids.flatMap((id) => records.get(id) ?? []).map(core)).map((r) => ({
    ...r,
    onSale: r.currentDiscountPct > 0,
  }));
  const input = inputFromSnapshot(
    {
      core: core(own),
      rivals,
      stats: {
        appid: game.appid, ownersRange: null, positiveReviews: null, negativeReviews: null,
        topTags: [], currentPlayers: null, averageCcu: null,
      },
      capturedAt: now.toISOString(),
    },
    null, // never a developer's private figures
    null,
    now,
  );
  const advice = recommend(input);
  return {
    appid: game.appid,
    day,
    adviceVersion: ADVICE_VERSION,
    appVersion: pkg.version,
    action: advice.action,
    suggestedDiscountPct: advice.suggestedDiscountPct,
    windowLabel: advice.window?.label ?? null,
    windowStart: asDate(advice.window?.start),
    windowEnd: asDate(advice.window?.end),
    actByDate: asDate(advice.actByDate),
    rivalsOnSaleFraction: input.rivalsOnSaleFraction,
    rivalAppids: rivals.map((r) => r.appid),
  };
}

async function recordFollowers(day: Date, gapMs: number, busyWaitMs: number, dayOver: () => boolean): Promise<void> {
  const [games, missing] = await Promise.all([
    prisma.recordedGame.findMany({ where: { recordedAs: { in: WITH_FOLLOWERS } }, orderBy: { recordedAs: "asc" } }),
    prisma.dailyRecord.findMany({ where: { day, followers: null }, select: { appid: true } }),
  ]);
  const todo = new Set(missing.map((r) => r.appid));
  let failuresInARow = 0;
  for (const { appid } of games.filter((g) => todo.has(g.appid))) {
    if (dayOver()) return;
    let wait = gapMs;
    try {
      const followers = await fetchFollowers(appid);
      if (dayOver()) return;
      if (followers !== null) await prisma.dailyRecord.update({ where: { appid_day: { appid, day } }, data: { followers } });
      failuresInARow = 0;
    } catch (e) {
      console.error(`Recorder: followers for ${appid} didn't load`, e);
      if (++failuresInARow === 3) return;
      // The skipped game is read on the next hourly run.
      if (e instanceof SteamBusyError) wait = busyWaitMs;
    }
    await sleep(wait);
  }
}

/** How much of a day is recorded. Totals only, safe to show publicly. */
export async function daySummary(day: Date) {
  const [games, prices, followers, advice] = await Promise.all([
    prisma.recordedGame.count(),
    prisma.dailyRecord.count({ where: { day } }),
    prisma.dailyRecord.count({ where: { day, followers: { not: null } } }),
    prisma.adviceRecord.count({ where: { day } }),
  ]);
  return { day: isoDay(day), games, prices, followers, advice };
}
