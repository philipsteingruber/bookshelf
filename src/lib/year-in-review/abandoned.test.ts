import { describe, expect, it } from "vitest";

import type { AbandonedReviewBook } from "./abandoned";
import { buildAbandonedStat } from "./abandoned";

const makeBook = (overrides: Partial<AbandonedReviewBook> = {}): AbandonedReviewBook => ({
  status: "DNF",
  dnfAt: new Date("2025-06-15T12:00:00Z"),
  ...overrides,
});

describe("buildAbandonedStat", () => {
  it("counts DNF books abandoned in the year", () => {
    const books = [makeBook(), makeBook()];

    expect(buildAbandonedStat({ year: 2025, books, settings: { timezone: "UTC" } })).toEqual({ count: 2 });
  });

  it("does not count a book abandoned in a different year", () => {
    const books = [makeBook(), makeBook({ dnfAt: new Date("2024-06-15T12:00:00Z") })];

    expect(buildAbandonedStat({ year: 2025, books, settings: { timezone: "UTC" } })).toEqual({ count: 1 });
  });

  it("places a book abandoned on New Year's Eve in the reader's timezone in the year it was abandoned there", () => {
    // 23:30 on 31 Dec 2025 in New York is already 2026 in UTC.
    const books = [makeBook({ dnfAt: new Date("2026-01-01T04:30:00Z") })];

    expect(buildAbandonedStat({ year: 2025, books, settings: { timezone: "America/New_York" } })).toEqual({ count: 1 });
  });

  it("does not count a DNF book without an abandonment date", () => {
    const books = [makeBook(), makeBook({ dnfAt: null })];

    expect(buildAbandonedStat({ year: 2025, books, settings: { timezone: "UTC" } })).toEqual({ count: 1 });
  });

  it("does not count a book that is no longer DNF", () => {
    const books = [makeBook(), makeBook({ status: "READING" })];

    expect(buildAbandonedStat({ year: 2025, books, settings: { timezone: "UTC" } })).toEqual({ count: 1 });
  });

  it("reports zero when no book was abandoned in the year", () => {
    expect(buildAbandonedStat({ year: 2025, books: [], settings: { timezone: "UTC" } })).toEqual({ count: 0 });
  });
});
