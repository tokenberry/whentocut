import { describe, it, expect } from "vitest";
import { definingTags, parseSearchResults } from "./rivalSearch";

describe("definingTags", () => {
  it("skips tags that fit almost any game", () => {
    expect(definingTags(["Farming Sim", "Pixel Graphics", "Multiplayer", "Life Sim", "RPG", "Agriculture"])).toEqual([
      "Farming Sim", "Life Sim", "Agriculture",
    ]);
  });

  it("falls back to broad tags when there is nothing more specific", () => {
    expect(definingTags(["Indie", "Action", "Dystopian "])).toEqual(["Dystopian", "Indie", "Action"]);
  });
});

describe("parseSearchResults", () => {
  it("keeps paid games in order", () => {
    const row = (id: number, price: string) => `<a href="x" data-ds-appid="${id}"><div ${price}></div></a>`;
    const html = row(1, 'data-price-final="1999"') + row(2, 'data-price-final="0"') + row(3, "") + row(4, 'data-price-final="499"');
    expect(parseSearchResults(html)).toEqual([1, 4]);
  });
});
