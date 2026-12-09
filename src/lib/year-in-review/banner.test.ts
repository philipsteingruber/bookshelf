import { describe, expect, it } from "vitest";

import { getBannerReviewYear } from "./banner";

describe("getBannerReviewYear", () => {
  it("points to the current year in December", () => {
    const year = getBannerReviewYear({
      now: new Date("2026-12-15T12:00:00Z"),
      timezone: "UTC",
      eligibleYears: [2026, 2025],
    });

    expect(year).toBe(2026);
  });

  it("points to the previous year in January", () => {
    const year = getBannerReviewYear({
      now: new Date("2027-01-10T12:00:00Z"),
      timezone: "UTC",
      eligibleYears: [2026, 2025],
    });

    expect(year).toBe(2026);
  });

  it("hides the banner when the seasonal year is not eligible", () => {
    const year = getBannerReviewYear({
      now: new Date("2026-12-15T12:00:00Z"),
      timezone: "UTC",
      eligibleYears: [2025],
    });

    expect(year).toBeNull();
  });

  it("hides the banner outside December and January", () => {
    const year = getBannerReviewYear({
      now: new Date("2026-11-15T12:00:00Z"),
      timezone: "UTC",
      eligibleYears: [2026, 2025],
    });

    expect(year).toBeNull();
  });

  it("shows the banner when December has started in the reader's timezone but not in UTC", () => {
    // Already 1 December in Tokyo while it is still 30 November in UTC.
    const year = getBannerReviewYear({
      now: new Date("2026-11-30T20:00:00Z"),
      timezone: "Asia/Tokyo",
      eligibleYears: [2026, 2025],
    });

    expect(year).toBe(2026);
  });

  it("hides the banner when December has started in UTC but not in the reader's timezone", () => {
    // Still 30 November in New York while it is already 1 December in UTC.
    const year = getBannerReviewYear({
      now: new Date("2026-12-01T03:00:00Z"),
      timezone: "America/New_York",
      eligibleYears: [2026, 2025],
    });

    expect(year).toBeNull();
  });
});
