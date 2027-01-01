import { daySummary, recordDay, utcDay } from "./record";

/**
 * Runs the recorder inside the app, so the server needs no cron entry.
 *
 * Starts at 19:00 UTC, after Steam's daily price change at 10 AM Pacific (17:00 or 18:00 UTC), and
 * goes again every hour until midnight to fill in whatever failed. A restart also triggers a run.
 */
const FIRST_HOUR_UTC = 19;
const CHECK_EVERY_MS = 60 * 60_000;
/** Lets the previous process finish when a deploy swaps the two. */
const FIRST_CHECK_MS = 2 * 60_000;

let running = false;

async function check(): Promise<void> {
  const now = new Date();
  if (running || now.getUTCHours() < FIRST_HOUR_UTC) return;
  running = true;
  try {
    await recordDay();
    console.log("Recorder:", JSON.stringify(await daySummary(utcDay(now))));
  } catch (e) {
    console.error("Recorder stopped early; it tries again within the hour", e);
  } finally {
    running = false;
  }
}

export function startRecorder(): void {
  setTimeout(check, FIRST_CHECK_MS);
  setInterval(check, CHECK_EVERY_MS);
}
