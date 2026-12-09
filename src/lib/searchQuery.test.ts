import { describe, expect, it } from "vitest";
import { matchesAllWords, matchRanges, normalizeQuery, queryWords } from "./searchQuery.js";

describe("normalizeQuery", () => {
  it("drops surrounding whitespace", () => {
    expect(normalizeQuery("gis ")).toBe("gis");
    expect(normalizeQuery("  PagoPA\t\n")).toBe("pagopa");
  });

  it("keeps inner spaces", () => {
    expect(normalizeQuery(" open data ")).toBe("open data");
  });

  it("matches a word that ends the search text once trimmed", () => {
    const searchText = "desktop gis";
    expect(searchText.includes("gis ")).toBe(false);
    expect(searchText.includes(normalizeQuery("gis "))).toBe(true);
  });

  it("returns an empty query for blank input", () => {
    expect(normalizeQuery("   ")).toBe("");
  });
});

describe("queryWords", () => {
  it("splits the query on any whitespace", () => {
    expect(queryWords(" GIS  open\tsource ")).toEqual(["gis", "open", "source"]);
    expect(queryWords("   ")).toEqual([]);
  });

  it("matches words that are apart or in another order", () => {
    const searchText = "qgis desktop gis for open data, released as open source";
    expect(searchText.includes("gis open source")).toBe(false);
    expect(matchesAllWords(searchText, queryWords("gis open source"))).toBe(true);
    expect(matchesAllWords(searchText, queryWords("source gis"))).toBe(true);
    expect(matchesAllWords(searchText, queryWords("gis portal"))).toBe(false);
  });
});

describe("matchRanges", () => {
  it("marks every word and merges overlapping matches", () => {
    expect(matchRanges("Open data GIS", queryWords("gis open"))).toEqual([[0, 4], [10, 13]]);
    expect(matchRanges("Opendata", queryWords("open pend"))).toEqual([[0, 5]]);
    expect(matchRanges("Map", queryWords("gis"))).toEqual([]);
  });
});
