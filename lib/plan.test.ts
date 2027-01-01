import { afterEach, describe, expect, it, vi } from "vitest";
import { proOnSale } from "./plan";

afterEach(() => vi.unstubAllEnvs());

describe("proOnSale", () => {
  it("stays off when only billing keys are set", () => {
    vi.stubEnv("POLAR_ACCESS_TOKEN", "t");
    vi.stubEnv("POLAR_PRODUCT_ID", "p");
    vi.stubEnv("PRO_ON_SALE", "");
    expect(proOnSale()).toBe(false);
  });
  it("needs both the switch and the billing keys", () => {
    vi.stubEnv("PRO_ON_SALE", "true");
    vi.stubEnv("POLAR_ACCESS_TOKEN", "t");
    vi.stubEnv("POLAR_PRODUCT_ID", "");
    expect(proOnSale()).toBe(false);
    vi.stubEnv("POLAR_PRODUCT_ID", "p");
    expect(proOnSale()).toBe(true);
  });
});
