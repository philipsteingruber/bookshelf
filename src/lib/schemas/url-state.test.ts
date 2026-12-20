import { describe, expect, it } from "vitest";

import { periodParser, serializeLibraryUrl, serializeStatsUrl } from "./url-state";

describe("serializeLibraryUrl", () => {
  it("adds no parameters for an empty Genre filter and no year", () => {
    expect(serializeLibraryUrl("/library", { genres: [], finished: null })).toBe("/library");
  });

  it("keeps every chosen Genre in the URL", () => {
    const url = new URL(serializeLibraryUrl("https://bookshelf.example/library", { genres: ["Fantasy", "Horror"] }));

    expect(url.searchParams.get("genres")).toBe("Fantasy,Horror");
  });

  it("keeps the chosen year finished in the URL", () => {
    const url = new URL(serializeLibraryUrl("https://bookshelf.example/library", { finished: 2025 }));

    expect(url.searchParams.get("finished")).toBe("2025");
  });
});

/** The Period a Stats URL holds, as the page reads it back. */
const periodOf = (url: string): unknown =>
  periodParser.parseServerSide(new URL(url).searchParams.get("period") ?? undefined);

describe("serializeStatsUrl", () => {
  const base = "https://bookshelf.example/stats";

  it("adds no parameters for the default Period", () => {
    expect(serializeStatsUrl("/stats", { period: "this-year", genres: [] })).toBe("/stats");
  });

  it("restores a preset from the URL", () => {
    expect(periodOf(serializeStatsUrl(base, { period: "last-12-months" }))).toBe("last-12-months");
  });

  it("restores a past calendar year from the URL", () => {
    expect(periodOf(serializeStatsUrl(base, { period: 2024 }))).toBe(2024);
  });

  it("restores a custom range from the URL", () => {
    const range = { from: "2025-02-03", to: "2025-04-05" };

    expect(periodOf(serializeStatsUrl(base, { period: range }))).toEqual(range);
  });

  it("falls back to This year for a custom range whose first day is after its last", () => {
    expect(periodOf(`${base}?period=2025-04-05..2025-02-03`)).toBe("this-year");
  });

  it("keeps every chosen Genre in the URL", () => {
    const url = new URL(serializeStatsUrl(base, { genres: ["Fantasy", "Horror"] }));

    expect(url.searchParams.get("genres")).toBe("Fantasy,Horror");
  });
});
