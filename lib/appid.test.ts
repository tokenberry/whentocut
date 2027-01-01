import { describe, expect, it } from "vitest";
import { parseAppid } from "./appid";

describe("parseAppid", () => {
  it("accepts ids and store URLs", () => {
    expect(parseAppid(" 1145360 ")).toBe(1145360);
    expect(parseAppid("https://store.steampowered.com/app/413150/Stardew_Valley/?l=en")).toBe(413150);
  });
  it("rejects anything else", () => {
    for (const bad of ["", "0", "-5", "1e3", "Hades", "https://example.com"]) expect(parseAppid(bad)).toBeNull();
  });
});
