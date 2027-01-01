/** What a developer told us about the discounts they have already run. */
export interface PastDiscounts {
  count: number;
  /** When the last one ended (YYYY-MM-DD), or null if not given. */
  lastEndedAt: string | null;
}

/** Read past discounts from the dashboard URL. Null when no valid count was given. */
export function parsePastDiscounts(past: unknown, ended: unknown, now: Date = new Date()): PastDiscounts | null {
  if (typeof past !== "string" || !/^\d{1,3}$/.test(past)) return null;
  const count = Number(past);
  const date = typeof ended === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ended) ? Date.parse(ended) : NaN;
  // A day of slack: "today" where the developer lives can be tomorrow in UTC.
  const valid = count > 0 && date <= now.getTime() + 86_400_000;
  return { count, lastEndedAt: valid ? (ended as string) : null };
}
