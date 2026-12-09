import { describe, expect, it } from "vitest";

import { getBannerReviewYear } from "./banner";

describe("getBannerReviewYear", () => {
  it("targets the current year during December", () => {
    const result = getBannerReviewYear({
      now: new Date("2026-12-10T12:00:00Z"),
      timezone: "UTC",
      eligibleYears: [2026, 2025],
    });

    expect(result).toBe(2026);
  });

  it("targets the previous year during January", () => {
    const result = getBannerReviewYear({
      now: new Date("2027-01-10T12:00:00Z"),
      timezone: "UTC",
      eligibleYears: [2026, 2025],
    });

    expect(result).toBe(2026);
  });

  it("targets no year outside December and January", () => {
    const result = getBannerReviewYear({
      now: new Date("2026-11-30T12:00:00Z"),
      timezone: "UTC",
      eligibleYears: [2026, 2025],
    });

    expect(result).toBeNull();
  });

  it("targets no year when the seasonal year is not eligible", () => {
    const result = getBannerReviewYear({
      now: new Date("2026-12-10T12:00:00Z"),
      timezone: "UTC",
      eligibleYears: [2025],
    });

    expect(result).toBeNull();
  });

  it("judges the month in the reader's timezone", () => {
    const result = getBannerReviewYear({
      now: new Date("2026-12-01T03:00:00Z"),
      timezone: "America/New_York",
      eligibleYears: [2026, 2025],
    });

    expect(result).toBeNull();
  });
});
