import { beforeEach, describe, expect, it, vi } from "vitest";
import { cached, clearCache } from "./cache";

beforeEach(() => clearCache());

describe("cached", () => {
  it("shares one load between concurrent callers", async () => {
    const loader = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return 7;
    });
    expect(await Promise.all([cached("a", 1000, loader), cached("a", 1000, loader)])).toEqual([7, 7]);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("retries after a failed load", async () => {
    await expect(cached("b", 1000, async () => { throw new Error("down"); })).rejects.toThrow("down");
    expect(await cached("b", 1000, async () => 1)).toBe(1);
  });
});
