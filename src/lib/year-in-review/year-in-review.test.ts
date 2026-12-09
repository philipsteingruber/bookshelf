import { assert, describe, expect, it } from "vitest";

import type { YearInReviewBook, YearInReviewInput } from "./year-in-review";
import { buildYearInReview, listEligibleYears, parseReviewYear } from "./year-in-review";

const READING_THRESHOLD = 200;

const makeBook = (overrides: Partial<YearInReviewBook> = {}): YearInReviewBook => ({
  id: 1,
  status: "READ",
  pageCount: 300,
  finishedAt: new Date("2025-06-15T12:00:00Z"),
  title: "A Book",
  author: "An Author",
  coverUrl: null,
  rating: null,
  ...overrides,
});

const makeFinishedBooks = (count: number, overrides: Partial<YearInReviewBook> = {}): YearInReviewBook[] =>
  Array.from({ length: count }, (_, index) => makeBook({ id: index + 1, ...overrides }));

const makeInput = (overrides: Partial<YearInReviewInput> = {}): YearInReviewInput => ({
  year: 2025,
  now: new Date("2026-03-01T12:00:00Z"),
  books: [],
  goal: null,
  settings: { timezone: "UTC", readingThreshold: READING_THRESHOLD },
  ...overrides,
});

describe("buildYearInReview", () => {
  it("reports a year with fewer than five Finished Books as ineligible", () => {
    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(4) }));

    expect(result.eligible).toBe(false);
  });

  it("reports the Finished Book count of an eligible year", () => {
    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(6) }));

    expect(result).toMatchObject({ eligible: true, review: { stats: { booksFinished: { count: 6 } } } });
  });

  it("does not count a book with a finish date whose status is not READ", () => {
    const books = [...makeFinishedBooks(5), makeBook({ id: 99, status: "DNF" })];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: 5 } } } });
  });

  it("does not count a book finished in a different year", () => {
    const books = [...makeFinishedBooks(5), makeBook({ id: 99, finishedAt: new Date("2024-06-15T12:00:00Z") })];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: 5 } } } });
  });

  it("assigns a book to the year it was finished in the reader's timezone", () => {
    // 02:00 UTC on New Year's Day is still New Year's Eve in New York
    const books = makeFinishedBooks(5, { finishedAt: new Date("2026-01-01T02:00:00Z") });

    const result = buildYearInReview(
      makeInput({ books, settings: { timezone: "America/New_York", readingThreshold: READING_THRESHOLD } }),
    );

    expect(result).toMatchObject({ eligible: true, review: { stats: { booksFinished: { count: 5 } } } });
  });

  it("does not count a book finished on New Year's Eve in the reader's timezone toward the following year", () => {
    // 03:00 UTC on New Year's Day 2025 is still New Year's Eve 2024 in New York
    const books = [...makeFinishedBooks(5), makeBook({ id: 99, finishedAt: new Date("2025-01-01T03:00:00Z") })];

    const result = buildYearInReview(
      makeInput({ books, settings: { timezone: "America/New_York", readingThreshold: READING_THRESHOLD } }),
    );

    expect(result).toMatchObject({ eligible: true, review: { stats: { booksFinished: { count: 5 } } } });
  });

  it("does not count a book below the Reading Threshold", () => {
    const books = [...makeFinishedBooks(5), makeBook({ id: 99, pageCount: READING_THRESHOLD - 1 })];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: 5 } } } });
  });

  it("counts a book whose page count equals the Reading Threshold", () => {
    const books = makeFinishedBooks(5, { pageCount: READING_THRESHOLD });

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ eligible: true, review: { stats: { booksFinished: { count: 5 } } } });
  });

  it("does not count a book without a page count", () => {
    const books = [...makeFinishedBooks(5), makeBook({ id: 99, pageCount: null })];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: 5 } } } });
  });

  describe("goal result", () => {
    it("reports the goal as met when the Finished Book count reaches it", () => {
      const result = buildYearInReview(makeInput({ books: makeFinishedBooks(6), goal: 6 }));

      expect(result).toMatchObject({ review: { stats: { booksFinished: { goal: { target: 6, met: true } } } } });
    });

    it("reports the goal as missed when the Finished Book count falls short of it", () => {
      const result = buildYearInReview(makeInput({ books: makeFinishedBooks(6), goal: 7 }));

      expect(result).toMatchObject({ review: { stats: { booksFinished: { goal: { target: 7, met: false } } } } });
    });

    it("leaves the goal result out when the year has no goal", () => {
      const result = buildYearInReview(makeInput({ books: makeFinishedBooks(6), goal: null }));

      assert(result.eligible, "expected an eligible year");
      expect(result.review.stats.booksFinished).not.toHaveProperty("goal");
    });
  });

  describe("in-progress year", () => {
    it("marks the current year as in progress", () => {
      const books = makeFinishedBooks(5, { finishedAt: new Date("2026-02-01T12:00:00Z") });

      const result = buildYearInReview(makeInput({ year: 2026, now: new Date("2026-03-01T12:00:00Z"), books }));

      expect(result).toMatchObject({ review: { isInProgress: true } });
    });

    it("marks a past year as complete", () => {
      const result = buildYearInReview(
        makeInput({ year: 2025, now: new Date("2026-03-01T12:00:00Z"), books: makeFinishedBooks(5) }),
      );

      expect(result).toMatchObject({ review: { isInProgress: false } });
    });

    it("judges the current year in the reader's timezone", () => {
      // 02:00 UTC on New Year's Day is still New Year's Eve in New York, so the old year is not over yet
      const result = buildYearInReview(
        makeInput({
          year: 2025,
          now: new Date("2026-01-01T02:00:00Z"),
          books: makeFinishedBooks(5),
          settings: { timezone: "America/New_York", readingThreshold: READING_THRESHOLD },
        }),
      );

      expect(result).toMatchObject({ review: { isInProgress: true } });
    });
  });

  describe("highest-rated books", () => {
    it("returns every Finished Book tied at the year's highest rating", () => {
      const books = [
        ...makeFinishedBooks(3, { rating: 3 }),
        makeBook({ id: 10, rating: 5 }),
        makeBook({ id: 11, rating: 5 }),
      ];
      const result = buildYearInReview(makeInput({ books }));
      assert(result.eligible, "expected an eligible year");
      expect(result.review.stats.highestRated?.rating).toBe(5);
      expect(result.review.stats.highestRated?.books.map((book) => book.id).sort()).toEqual([10, 11]);
    });

    it("leaves the highest-rated books out when no Finished Book is rated", () => {
      const result = buildYearInReview(makeInput({ books: makeFinishedBooks(5, { rating: null }) }));
      assert(result.eligible, "expected an eligible year");
      expect(result.review.stats).not.toHaveProperty("highestRated");
    });

    it("ranks the top five rated books by rating, then by most recent finish", () => {
      const books = [
        makeBook({ id: 1, rating: 3, finishedAt: new Date("2025-12-01T12:00:00Z") }),
        makeBook({ id: 2, rating: 5, finishedAt: new Date("2025-02-01T12:00:00Z") }),
        makeBook({ id: 3, rating: 4, finishedAt: new Date("2025-03-01T12:00:00Z") }),
        makeBook({ id: 4, rating: 5, finishedAt: new Date("2025-09-01T12:00:00Z") }),
        makeBook({ id: 5, rating: 4, finishedAt: new Date("2025-10-01T12:00:00Z") }),
        makeBook({ id: 6, rating: 2, finishedAt: new Date("2025-11-01T12:00:00Z") }),
        makeBook({ id: 7, rating: 3, finishedAt: new Date("2025-04-01T12:00:00Z") }),
      ];
      const result = buildYearInReview(makeInput({ books }));
      assert(result.eligible, "expected an eligible year");
      expect(result.review.stats.highestRated?.topFive.map((book) => book.id)).toEqual([4, 2, 5, 3, 1]);
    });

    it("leaves unrated books out of the top five when fewer than five are rated", () => {
      const books = [...makeFinishedBooks(4, { rating: null }), makeBook({ id: 10, rating: 4 })];
      const result = buildYearInReview(makeInput({ books }));
      assert(result.eligible, "expected an eligible year");
      expect(result.review.stats.highestRated?.topFive.map((book) => book.id)).toEqual([10]);
    });

    it("ignores a rated book that is not a Finished Book", () => {
      const books = [
        ...makeFinishedBooks(5, { rating: 3 }),
        makeBook({ id: 98, status: "DNF", rating: 5 }),
        makeBook({ id: 99, pageCount: READING_THRESHOLD - 1, rating: 5 }),
      ];
      const result = buildYearInReview(makeInput({ books }));
      assert(result.eligible, "expected an eligible year");
      expect(result.review.stats.highestRated?.rating).toBe(3);
    });
  });
});

describe("listEligibleYears", () => {
  const settings = { timezone: "UTC", readingThreshold: READING_THRESHOLD };

  it("lists a year with at least five Finished Books", () => {
    const books = makeFinishedBooks(5, { finishedAt: new Date("2024-06-15T12:00:00Z") });

    expect(listEligibleYears(books, settings)).toEqual([2024]);
  });

  it("orders eligible years most recent first", () => {
    const books = [
      ...makeFinishedBooks(5, { finishedAt: new Date("2023-06-15T12:00:00Z") }),
      ...makeFinishedBooks(5, { finishedAt: new Date("2025-06-15T12:00:00Z") }),
    ];

    expect(listEligibleYears(books, settings)).toEqual([2025, 2023]);
  });

  it("leaves out a year with fewer than five Finished Books", () => {
    const books = makeFinishedBooks(4, { finishedAt: new Date("2024-06-15T12:00:00Z") });

    expect(listEligibleYears(books, settings)).toEqual([]);
  });

  it("leaves out a year whose books only qualify when the Reading Threshold is ignored", () => {
    const books = makeFinishedBooks(5, { pageCount: READING_THRESHOLD - 1 });

    expect(listEligibleYears(books, settings)).toEqual([]);
  });
});

describe("parseReviewYear", () => {
  it("reads a four-digit year from a route segment", () => {
    expect(parseReviewYear("2025")).toBe(2025);
  });

  it("rejects a segment that is not a four-digit year", () => {
    expect(parseReviewYear("twenty")).toBeNull();
  });

  it("rejects year zero", () => {
    expect(parseReviewYear("0000")).toBeNull();
  });
});
