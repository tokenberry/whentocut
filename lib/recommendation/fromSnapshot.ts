import { GameSnapshot } from "../steam/types";
import { rivalsOnSaleFraction } from "../steam/aggregate";
import { PartnerStats } from "../steam/partnerClient";
import { RecommendationInput } from "./types";

/**
 * Map a public GameSnapshot (+ optional private partner stats) into engine input.
 * Past discounts come from snap.history and are unknown (null) when it is. playerTrend needs
 * stored snapshots, which do not exist yet.
 */
export function inputFromSnapshot(
  snap: GameSnapshot,
  partner: PartnerStats | null,
  now: Date = new Date(),
): RecommendationInput {
  const { core, history } = snap;
  return {
    currentPriceCents: core.currentPriceCents ?? 0,
    basePriceCents: core.basePriceCents ?? 0,
    currentDiscountPct: core.currentDiscountPct,
    releaseDate: core.releaseDate ?? now.toISOString().slice(0, 10),
    lastDiscountEndedAt: history?.lastDiscountEndedAt ?? null,
    lastPriceIncreaseAt: history?.lastPriceIncreaseAt ?? null,
    priorDiscountCount: history?.discountCount ?? null,
    playerTrend: null,
    rivalsOnSaleFraction: rivalsOnSaleFraction(snap.rivals),
    wishlistCount: partner?.wishlistCount ?? null,
    recentWishlistAdds: partner?.wishlistAdds30d ?? null,
    now,
  };
}
