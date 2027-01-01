import { Recommendation } from "@/lib/recommendation/types";
import { formatDate, formatPrice, formatRange } from "@/lib/format";

const ACTION_LABEL: Record<Recommendation["action"], string> = {
  discount_now: "Discount now",
  schedule_for_sale: "Wait for the next sale",
  hold: "Hold full price",
  blocked: "Steam rules block a discount",
};

export default function RecommendationCard({
  rec,
  basePriceCents,
  currency,
  currentDiscountPct = 0,
  heading: Heading = "h2",
}: {
  rec: Recommendation;
  basePriceCents: number | null;
  currency: string | null;
  currentDiscountPct?: number;
  heading?: "h2" | "h3";
}) {
  const pct = rec.suggestedDiscountPct;
  return (
    <section className={`rec ${rec.action}`}>
      <Heading className="rec-action">
        {currentDiscountPct > 0 ? `Already on sale at ${currentDiscountPct}% off` : ACTION_LABEL[rec.action]}
      </Heading>
      {pct !== null && (
        <div className="price-tag">
          <span className="pct">-{pct}%</span>
          {basePriceCents ? (
            <span className="prices">
              <s>{formatPrice(basePriceCents, currency)}</s>
              <strong>{formatPrice(Math.round(basePriceCents * (1 - pct / 100)), currency)}</strong>
            </span>
          ) : null}
        </div>
      )}
      {/* A game already on sale gets a status, not advice, so there is nothing to rate. */}
      {currentDiscountPct === 0 && (
        <dl className="rec-facts">
          {rec.window && (
            <div>
              <dt>{rec.window.label}</dt>
              <dd>{formatRange(rec.window.start, rec.window.end)}</dd>
            </div>
          )}
          {rec.actByDate && (
            <div>
              <dt>{rec.action === "blocked" ? "Clear from" : "Act by"}</dt>
              <dd>{formatDate(rec.actByDate)}</dd>
            </div>
          )}
          <div>
            <dt>Confidence</dt>
            <dd>{Math.round(rec.confidence * 100)}%</dd>
          </div>
        </dl>
      )}
      <ul className="reasons">
        {rec.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </section>
  );
}
