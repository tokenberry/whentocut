import { describe, it, expect } from "vitest";
import { parsePastDiscounts } from "./pastDiscounts";

const NOW = new Date("2027-01-10T12:00:00Z");

describe("parsePastDiscounts", () => {
  it("reads a count and an end date", () => {
    expect(parsePastDiscounts("3", "2026-12-20", NOW)).toEqual({ count: 3, lastEndedAt: "2026-12-20" });
    expect(parsePastDiscounts("3", "", NOW)).toEqual({ count: 3, lastEndedAt: null });
  });

  it("drops dates that can't be right", () => {
    for (const ended of ["2027-02-01", "2026-13-45", "yesterday", ["2026-12-20"]])
      expect(parsePastDiscounts("3", ended, NOW)?.lastEndedAt).toBeNull();
    expect(parsePastDiscounts("0", "2026-12-20", NOW)).toEqual({ count: 0, lastEndedAt: null });
  });

  it("is unknown without a valid count", () => {
    for (const past of [undefined, "", "-1", "two", ["1", "2"]]) expect(parsePastDiscounts(past, "2026-12-20", NOW)).toBeNull();
  });
});
