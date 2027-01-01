import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { SteamSale } from "../salesCalendar";
import { recommend } from "./engine";
import { ADVICE_VERSION } from "./version";

/** Fingerprint of the advice each version gives. Add a line for a new version; never edit an old one. */
const FINGERPRINTS: Record<number, string> = { 1: "7e688e7b09fb3ff2" };

const SALE: SteamSale[] = [
  { name: "Test Sale", kind: "seasonal", start: "2026-06-25", end: "2026-07-09", cooldownExempt: true },
];

function fingerprint(): string {
  const advice: unknown[] = [];
  for (const today of ["2026-04-01", "2026-06-12", "2026-06-20", "2026-06-30", "2026-08-01"])
    for (const releaseDate of ["2026-05-20", "2025-06-01", "2020-01-01"])
      for (const currentDiscountPct of [0, 30])
        for (const lastDiscountEndedAt of [null, "2026-03-20", "2026-06-05"])
          for (const priorDiscountCount of [null, 0, 1, 2, 3, 4, 9])
            for (const rivalsOnSaleFraction of [null, 0.2, 0.5])
              for (const playerTrend of [null, -0.3])
                for (const lastPriceIncreaseAt of [null, "2026-06-10"]) {
                  const r = recommend(
                    {
                      currentPriceCents: 1999, basePriceCents: 1999, currentDiscountPct, releaseDate,
                      lastDiscountEndedAt, lastPriceIncreaseAt, priorDiscountCount, playerTrend,
                      rivalsOnSaleFraction, wishlistCount: null, recentWishlistAdds: null,
                      now: new Date(`${today}T12:00:00Z`),
                    },
                    SALE,
                  );
                  advice.push([r.action, r.suggestedDiscountPct, r.window?.start ?? null, r.actByDate]);
                }
  return createHash("sha256").update(JSON.stringify(advice)).digest("hex").slice(0, 16);
}

describe("ADVICE_VERSION", () => {
  it("goes up when the advice changes", () => {
    expect(fingerprint(), "The advice changed: raise ADVICE_VERSION and add its fingerprint").toBe(
      FINGERPRINTS[ADVICE_VERSION],
    );
  });
});
