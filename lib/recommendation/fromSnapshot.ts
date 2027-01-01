import { GameSnapshot } from "../steam/types";
import { rivalsOnSaleFraction } from "../steam/aggregate";
import { PartnerStats } from "../steam/partnerClient";
import { RecommendationInput } from "./types";
import { PastDiscounts } from "./pastDiscounts";

/**
 * Map a public GameSnapshot (+ optional private partner stats) into engine input.
 * Steam publishes no discount history, so past discounts are what the developer entered, or
 * unknown. playerTrend and lastPriceIncreaseAt would need stored snapshots.
 */
export function inputFromSnapshot(
  snap: GameSnapshot,
  partner: PartnerStats | null,
  past: PastDiscounts | null = null,
  now: Date = new Date(),
): RecommendationInput {
  const { core } = snap;
  return {
    currentPriceCents: core.currentPriceCents ?? 0,
    basePriceCents: core.basePriceCents ?? 0,
    currentDiscountPct: core.currentDiscountPct,
    releaseDate: core.releaseDate ?? now.toISOString().slice(0, 10),
    lastDiscountEndedAt: past?.lastEndedAt ?? null,
    lastPriceIncreaseAt: null,
    priorDiscountCount: past?.count ?? null,
    playerTrend: null,
    rivalsOnSaleFraction: rivalsOnSaleFraction(snap.rivals),
    wishlistCount: partner?.wishlistCount ?? null,
    recentWishlistAdds: partner?.wishlistAdds30d ?? null,
    now,
  };
}
