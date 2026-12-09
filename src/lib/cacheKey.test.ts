import { describe, expect, it } from "vitest";
import { dataCacheKey } from "./cacheKey";

describe("dataCacheKey", () => {
  it("is stable for equal data", () => {
    const value = { name: "tool", stats: { stars: { max: 10 } } };
    expect(dataCacheKey(value)).toBe(dataCacheKey({ name: "tool", stats: { stars: { max: 10 } } }));
  });

  it("ignores object key order at any depth", () => {
    expect(dataCacheKey({ a: 1, b: { c: 2, d: 3 } })).toBe(dataCacheKey({ b: { d: 3, c: 2 }, a: 1 }));
  });

  it("changes when a nested value changes", () => {
    expect(dataCacheKey({ a: { b: 1 } })).not.toBe(dataCacheKey({ a: { b: 2 } }));
  });

  it("changes when a parsed YAML release date changes", () => {
    const before = { releaseDate: new Date("2025-01-01") };
    const after = { releaseDate: new Date("2026-12-09") };
    expect(dataCacheKey({ software: { publiccode: before } })).not.toBe(
      dataCacheKey({ software: { publiccode: after } }),
    );
  });

  it("is stable for equal dates inside arrays and objects", () => {
    const date = "2026-12-09T00:00:00.000Z";
    expect(dataCacheKey([{ releaseDate: new Date(date) }])).toBe(
      dataCacheKey([{ releaseDate: new Date(date) }]),
    );
    expect(dataCacheKey([{ releaseDate: new Date(date) }])).not.toBe(
      dataCacheKey([{ releaseDate: new Date("2025-01-01") }]),
    );
    expect(dataCacheKey(new Date(date))).not.toBe(dataCacheKey({}));
  });

  it("keeps array order significant", () => {
    expect(dataCacheKey([1, 2])).not.toBe(dataCacheKey([2, 1]));
  });

  it("treats an undefined property as absent", () => {
    expect(dataCacheKey({ a: 1, t: undefined })).toBe(dataCacheKey({ a: 1 }));
  });

  it("distinguishes null from absent", () => {
    expect(dataCacheKey({ a: null })).not.toBe(dataCacheKey({}));
  });
});
