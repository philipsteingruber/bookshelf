import { describe, expect, it } from "vitest";

import type { PeriodSelection } from "@/lib/period-stats/period";

import { periodParser, serializeLibraryUrl, steamLevelsParser } from "./url-state";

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

  it("keeps every chosen Steam Level in the URL", () => {
    const url = new URL(serializeLibraryUrl("https://bookshelf.example/library", { steam: [1, 4] }));

    expect(url.searchParams.get("steam")).toBe("1,4");
  });
});

describe("steamLevelsParser", () => {
  it("ignores values in the URL that aren't Steam Levels", () => {
    expect(steamLevelsParser.parseServerSide("0,4,6,spicy")).toEqual([4]);
  });
});

/** A Period written to the URL and read back, as a reload or bookmark does. */
const roundTrip = (period: PeriodSelection): PeriodSelection =>
  periodParser.parseServerSide(periodParser.serialize(period));

describe("periodParser", () => {
  it("reads a URL without a Period as This year", () => {
    expect(periodParser.parseServerSide(undefined)).toBe("this-year");
  });

  it("restores a preset from the URL", () => {
    expect(roundTrip("last-12-months")).toBe("last-12-months");
  });

  it("restores a past calendar year from the URL", () => {
    expect(roundTrip(2024)).toBe(2024);
  });

  it("restores a custom range from the URL", () => {
    const range = { from: "2025-02-03", to: "2025-04-05" };

    expect(roundTrip(range)).toEqual(range);
  });

  it("falls back to This year for a custom range whose first day is after its last", () => {
    expect(periodParser.parseServerSide("2025-04-05..2025-02-03")).toBe("this-year");
  });
});
