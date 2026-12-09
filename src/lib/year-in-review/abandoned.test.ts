import { describe, expect, it } from "vitest";

import type { AbandonedReviewBook } from "./abandoned";
import { buildAbandonedStat } from "./abandoned";
import { makeFinishedBooks, makeReviewBook, makeReviewInput } from "./test-fixtures";
import type { YearInReviewBook } from "./year-in-review";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS } from "./year-in-review";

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

describe("abandonedStat", () => {
  const abandonedBook = (id: number): YearInReviewBook =>
    makeReviewBook({ id, status: "DNF", finishedAt: null, dnfAt: new Date("2025-03-10T12:00:00Z") });

  it("reports the year's Abandoned Book count", () => {
    const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS), abandonedBook(98), abandonedBook(99)];

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({ review: { stats: { abandoned: { count: 2 } } } });
  });

  it("reports zero Abandoned Books rather than leaving the stat out", () => {
    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS) }));

    expect(result).toMatchObject({ review: { stats: { abandoned: { count: 0 } } } });
  });
});
