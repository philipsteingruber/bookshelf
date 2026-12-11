import { describe, expect, it } from "vitest";

import { getSeasonalReviewYear } from "./banner";

describe("getSeasonalReviewYear", () => {
  it("points to the current year in December", () => {
    const year = getSeasonalReviewYear({ now: new Date("2026-12-15T12:00:00Z"), timezone: "UTC" });

    expect(year).toBe(2026);
  });

  it("points to the previous year in January", () => {
    const year = getSeasonalReviewYear({ now: new Date("2027-01-10T12:00:00Z"), timezone: "UTC" });

    expect(year).toBe(2026);
  });

  it("points to the previous year on the last day of the January season", () => {
    const year = getSeasonalReviewYear({ now: new Date("2027-01-15T23:00:00Z"), timezone: "UTC" });

    expect(year).toBe(2026);
  });

  it("returns no year once the January season has ended", () => {
    const year = getSeasonalReviewYear({ now: new Date("2027-01-16T00:00:00Z"), timezone: "UTC" });

    expect(year).toBeNull();
  });

  it("returns no year once the January season has ended in the reader's timezone but not in UTC", () => {
    // Already 16 January in Tokyo while it is still 15 January in UTC.
    const year = getSeasonalReviewYear({ now: new Date("2027-01-15T20:00:00Z"), timezone: "Asia/Tokyo" });

    expect(year).toBeNull();
  });

  it("returns no year between the January and December seasons", () => {
    const year = getSeasonalReviewYear({ now: new Date("2026-11-15T12:00:00Z"), timezone: "UTC" });

    expect(year).toBeNull();
  });

  it("returns the year once December has started in the reader's timezone but not in UTC", () => {
    // Already 1 December in Tokyo while it is still 30 November in UTC.
    const year = getSeasonalReviewYear({ now: new Date("2026-11-30T20:00:00Z"), timezone: "Asia/Tokyo" });

    expect(year).toBe(2026);
  });

  it("returns no year while December has started in UTC but not in the reader's timezone", () => {
    // Still 30 November in New York while it is already 1 December in UTC.
    const year = getSeasonalReviewYear({ now: new Date("2026-12-01T03:00:00Z"), timezone: "America/New_York" });

    expect(year).toBeNull();
  });
});
