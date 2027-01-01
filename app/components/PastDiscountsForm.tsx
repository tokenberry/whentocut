import { PastDiscounts } from "@/lib/recommendation/pastDiscounts";

/** Plain GET form: the answers live in the page URL, so nothing is stored. */
export default function PastDiscountsForm({ past }: { past: PastDiscounts | null }) {
  return (
    <section className="panel">
      <h2>Is this your game?</h2>
      <p className="muted">
        Steam doesn&apos;t publish past discounts. Enter yours and the advice will use them for the depth and the
        30-day cooldown.
      </p>
      <form className="past" method="get">
        <label>
          Discounts run so far
          <input type="number" name="past" min={0} max={999} required defaultValue={past?.count} />
        </label>
        <label>
          Last one ended
          <input type="date" name="ended" defaultValue={past?.lastEndedAt ?? undefined} />
        </label>
        <button type="submit">Update advice</button>
      </form>
    </section>
  );
}
