import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchPriceHistory, summarizeHistory, PriceChange } from "./priceHistory";

const NOW = new Date("2027-01-10T00:00:00Z");
const at = (timestamp: string, regular: number, cut: number): PriceChange => ({
  timestamp,
  deal: { regular: { amountInt: regular }, cut },
});

describe("summarizeHistory", () => {
  it("counts separate discounts and finds when the last one ended", () => {
    const log = [
      at("2026-12-01T18:00:00+00:00", 1999, 0),
      at("2026-11-24T18:00:00+00:00", 1999, 40),
      at("2026-07-09T18:00:00+00:00", 1999, 0),
      at("2026-06-30T18:00:00+00:00", 1999, 33), // deepened mid-sale: still one discount
      at("2026-06-25T18:00:00+00:00", 1999, 25),
      at("2026-01-01T18:00:00+00:00", 1999, 0),
    ];
    expect(summarizeHistory(log, NOW)).toEqual({
      discountCount: 2,
      deepestPct: 40,
      lastDiscountEndedAt: "2026-12-01T18:00:00.000Z",
      lastPriceIncreaseAt: null,
    });
  });

  it("spots base-price increases but not cuts", () => {
    const log = [at("2026-01-01T00:00:00Z", 1499, 0), at("2026-12-20T00:00:00Z", 1999, 0), at("2027-01-02T00:00:00Z", 1799, 0)];
    expect(summarizeHistory(log, NOW).lastPriceIncreaseAt).toBe("2026-12-20T00:00:00.000Z");
  });

  it("treats a discount still open in the log as having just ended", () => {
    expect(summarizeHistory([at("2027-01-01T00:00:00Z", 1999, 20)], NOW).lastDiscountEndedAt).toBe(NOW.toISOString());
  });
});

describe("fetchPriceHistory", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is unknown without a key, and when the service fails", async () => {
    vi.stubEnv("ITAD_API_KEY", "");
    expect(await fetchPriceHistory(1)).toBeNull();
    vi.stubEnv("ITAD_API_KEY", "k");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await fetchPriceHistory(1)).toBeNull();
  });
});
