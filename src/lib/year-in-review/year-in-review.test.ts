import { describe, expect, it } from "vitest";

import { makeFinishedBooks, makeReviewBook, makeReviewInput, READING_THRESHOLD } from "./test-fixtures";
import { buildYearInReview, listEligibleYears, MINIMUM_FINISHED_BOOKS, parseReviewYear } from "./year-in-review";

describe("buildYearInReview", () => {
  it("reports a year below the minimum Finished Book count as ineligible", () => {
    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS - 1) }));

    expect(result.eligible).toBe(false);
  });

  it("reports the Finished Book count of an eligible year", () => {
    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS + 1) }));

    expect(result).toMatchObject({
      eligible: true,
      review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS + 1 } } },
    });
  });

  it("does not count a book finished in a different year", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
      makeReviewBook({ id: 99, finishedAt: new Date("2024-06-15T12:00:00Z") }),
    ];

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS } } } });
  });

  it("does not count a book with a finish date whose status is not READ", () => {
    const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS), makeReviewBook({ id: 99, status: "DNF" })];

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS } } } });
  });

  it("does not count a book below the Reading Threshold", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
      makeReviewBook({ id: 99, pageCount: READING_THRESHOLD - 1 }),
    ];

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS } } } });
  });

  it("counts a book exactly at the Reading Threshold", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
      makeReviewBook({ id: 99, pageCount: READING_THRESHOLD }),
    ];

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS + 1 } } } });
  });

  it("assigns a book finished on New Year's Eve in the reader's timezone to the earlier year", () => {
    // 02:00 UTC on New Year's Day 2026 is still New Year's Eve 2025 in New York
    const books = makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { finishedAt: new Date("2026-01-01T02:00:00Z") });

    const result = buildYearInReview(
      makeReviewInput({ books, settings: { timezone: "America/New_York", readingThreshold: READING_THRESHOLD } }),
    );

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS } } } });
  });

  it("does not count a book finished on the previous New Year's Eve in the reader's timezone", () => {
    // 03:00 UTC on New Year's Day 2025 is still New Year's Eve 2024 in New York
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
      makeReviewBook({ id: 99, finishedAt: new Date("2025-01-01T03:00:00Z") }),
    ];

    const result = buildYearInReview(
      makeReviewInput({ books, settings: { timezone: "America/New_York", readingThreshold: READING_THRESHOLD } }),
    );

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS } } } });
  });

  it("never counts an Abandoned Book with a finish date as a Finished Book", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
      makeReviewBook({ id: 99, status: "DNF", dnfAt: new Date("2025-03-10T12:00:00Z") }),
    ];

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS } } } });
  });

  it("marks the current year in the reader's timezone as in progress", () => {
    const result = buildYearInReview(
      makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS), now: new Date("2025-09-01T12:00:00Z") }),
    );

    expect(result).toMatchObject({ review: { isInProgress: true } });
  });

  it("marks a past year as complete", () => {
    const result = buildYearInReview(
      makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS), now: new Date("2026-01-02T12:00:00Z") }),
    );

    expect(result).toMatchObject({ review: { isInProgress: false } });
  });
});

describe("listEligibleYears", () => {
  const settings = { timezone: "UTC", readingThreshold: READING_THRESHOLD };

  it("lists only the years that reach the minimum Finished Book count", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS - 1, { finishedAt: new Date("2024-06-15T12:00:00Z") }),
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { finishedAt: new Date("2025-06-15T12:00:00Z") }),
    ];

    expect(listEligibleYears(books, settings)).toEqual([2025]);
  });

  it("orders the years most recent first", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { finishedAt: new Date("2023-06-15T12:00:00Z") }),
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { finishedAt: new Date("2025-06-15T12:00:00Z") }),
    ];

    expect(listEligibleYears(books, settings)).toEqual([2025, 2023]);
  });

  it("ignores books that are not Finished Books when counting a year", () => {
    const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS - 1), makeReviewBook({ id: 99, status: "DNF" })];

    expect(listEligibleYears(books, settings)).toEqual([]);
  });
});

describe("parseReviewYear", () => {
  it("parses a four-digit year", () => {
    expect(parseReviewYear("2025")).toBe(2025);
  });

  it("rejects a segment that is not a four-digit year", () => {
    expect(parseReviewYear("20x5")).toBeNull();
  });

  it("rejects year zero", () => {
    expect(parseReviewYear("0000")).toBeNull();
  });
});
