import { assert, describe, expect, it } from "vitest";

import { createFakeReadingProgressWithBook } from "@/lib/test-utils";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

import type { YearInReviewBook, YearInReviewInput } from "./year-in-review";
import { buildYearInReview, listEligibleYears, parseReviewYear } from "./year-in-review";

const READING_THRESHOLD = 200;

const makeBook = (overrides: Partial<YearInReviewBook> = {}): YearInReviewBook => ({
  id: 1,
  title: "A Book",
  author: "An Author",
  status: "READ",
  pageCount: 300,
  finishedAt: new Date("2025-06-15T12:00:00Z"),
  abandonedAt: null,
  coverUrl: null,
  rating: null,
  ...overrides,
});

const makeFinishedBooks = (count: number, overrides: Partial<YearInReviewBook> = {}): YearInReviewBook[] =>
  Array.from({ length: count }, (_, index) => makeBook({ id: index + 1, ...overrides }));

/** A progress entry on a 100-page book, so `progress` (a percentage) equals the pages read so far. */
const makeProgress = (createdAt: string, progress: number, bookId = 1): ReadingProgressWithBook =>
  createFakeReadingProgressWithBook({
    bookId,
    progress,
    createdAt: new Date(createdAt),
    book: { id: bookId, pageCount: 100, title: "Streak Book" },
  });

const makeInput = (overrides: Partial<YearInReviewInput> = {}): YearInReviewInput => ({
  year: 2025,
  now: new Date("2026-03-01T12:00:00Z"),
  books: [],
  progress: [],
  goal: null,
  minimumPagesForStreak: 0,
  settings: { timezone: "UTC", readingThreshold: READING_THRESHOLD },
  ...overrides,
});

describe("buildYearInReview", () => {
  it("reports a year below the minimum number of Finished Books as ineligible", () => {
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

  describe("book length", () => {
    it("reports the Finished Book with the most pages as the longest", () => {
      const books = [...makeFinishedBooks(5), makeBook({ id: 99, title: "Doorstopper", pageCount: 900 })];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { bookLength: { longest: { title: "Doorstopper", pageCount: 900 } } } } });
    });

    it("reports the Finished Book with the fewest pages as the shortest", () => {
      const books = [...makeFinishedBooks(5), makeBook({ id: 99, title: "Novella", pageCount: 250 })];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { bookLength: { shortest: { title: "Novella", pageCount: 250 } } } } });
    });

    it("does not report a book below the Reading Threshold as the shortest", () => {
      const books = [
        ...makeFinishedBooks(5),
        makeBook({ id: 98, title: "Novella", pageCount: READING_THRESHOLD }),
        makeBook({ id: 99, title: "Pamphlet", pageCount: READING_THRESHOLD - 1 }),
      ];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { bookLength: { shortest: { title: "Novella" } } } } });
    });
  });

  describe("top authors", () => {
    /** Finished Books that each have a different author. */
    const makeBooksByDistinctAuthors = (count: number): YearInReviewBook[] =>
      makeFinishedBooks(count).map((book) => ({ ...book, author: `Author ${book.id}` }));

    it("reports the author with the most Finished Books", () => {
      const books = [
        ...makeBooksByDistinctAuthors(4),
        makeBook({ id: 98, author: "Ursula K. Le Guin" }),
        makeBook({ id: 99, author: "Ursula K. Le Guin" }),
      ];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { topAuthors: { authors: ["Ursula K. Le Guin"], bookCount: 2 } } } });
    });

    it("reports every author tied at the highest Finished Book count in alphabetical order", () => {
      const books = [
        ...makeBooksByDistinctAuthors(3),
        makeBook({ id: 96, author: "Ursula K. Le Guin" }),
        makeBook({ id: 97, author: "Ursula K. Le Guin" }),
        makeBook({ id: 98, author: "Iain M. Banks" }),
        makeBook({ id: 99, author: "Iain M. Banks" }),
      ];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({
        review: { stats: { topAuthors: { authors: ["Iain M. Banks", "Ursula K. Le Guin"], bookCount: 2 } } },
      });
    });

    it("leaves top authors out when no author has more than one Finished Book", () => {
      const result = buildYearInReview(makeInput({ books: makeBooksByDistinctAuthors(6) }));

      assert(result.eligible, "expected an eligible year");
      expect(result.review.stats).not.toHaveProperty("topAuthors");
    });

    it("does not count an author's book below the Reading Threshold", () => {
      const books = [
        ...makeBooksByDistinctAuthors(5),
        makeBook({ id: 98, author: "Ursula K. Le Guin" }),
        makeBook({ id: 99, author: "Ursula K. Le Guin", pageCount: READING_THRESHOLD - 1 }),
      ];

      const result = buildYearInReview(makeInput({ books }));

      assert(result.eligible, "expected an eligible year");
      expect(result.review.stats).not.toHaveProperty("topAuthors");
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
  describe("abandoned books", () => {
    const makeAbandonedBook = (overrides: Partial<YearInReviewBook> = {}): YearInReviewBook =>
      makeBook({
        id: 100,
        status: "DNF",
        finishedAt: null,
        abandonedAt: new Date("2025-06-15T12:00:00Z"),
        ...overrides,
      });

    it("reports zero abandoned books for a year without any", () => {
      const result = buildYearInReview(makeInput({ books: makeFinishedBooks(5) }));

      expect(result).toMatchObject({ review: { stats: { abandoned: { count: 0 } } } });
    });

    it("counts a book abandoned during the year", () => {
      const books = [...makeFinishedBooks(5), makeAbandonedBook()];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { abandoned: { count: 1 } } } });
    });

    it("does not count a book abandoned in a different year", () => {
      const books = [...makeFinishedBooks(5), makeAbandonedBook({ abandonedAt: new Date("2024-06-15T12:00:00Z") })];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { abandoned: { count: 0 } } } });
    });

    it("does not count a DNF without an abandon date", () => {
      const books = [...makeFinishedBooks(5), makeAbandonedBook({ abandonedAt: null })];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { abandoned: { count: 0 } } } });
    });

    it("assigns an abandoned book to the year it was abandoned in the reader's timezone", () => {
      // 03:00 UTC on New Year's Day 2026 is still New Year's Eve 2025 in New York
      const books = [...makeFinishedBooks(5), makeAbandonedBook({ abandonedAt: new Date("2026-01-01T03:00:00Z") })];

      const result = buildYearInReview(
        makeInput({ books, settings: { timezone: "America/New_York", readingThreshold: READING_THRESHOLD } }),
      );

      expect(result).toMatchObject({ review: { stats: { abandoned: { count: 1 } } } });
    });

    it("does not count an abandoned book with a finish date as a Finished Book", () => {
      const books = [...makeFinishedBooks(5), makeAbandonedBook({ finishedAt: new Date("2025-06-15T12:00:00Z") })];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { booksFinished: { count: 5 }, abandoned: { count: 1 } } } });
    });

    it("does not count a book with an abandon date whose status is no longer DNF", () => {
      const books = [...makeFinishedBooks(5), makeAbandonedBook({ status: "READING" })];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { abandoned: { count: 0 } } } });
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

    it("ranks the Summary Card's top-rated books by rating, then by most recent finish", () => {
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

    it("fills the Summary Card's top-rated books with rated books only", () => {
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

describe("buildYearInReview Pages Read", () => {
  it("reports the Pages Read of the year", () => {
    const books = [...makeFinishedBooks(5), makeBook({ id: 99, status: "READING", pageCount: 100, finishedAt: null })];
    // The five Finished Books add their whole page count on their finish date; the book in progress adds half its pages
    const progress = [makeProgress("2025-08-01T12:00:00Z", 50, 99)];

    const result = buildYearInReview(makeInput({ books, progress }));

    expect(result).toMatchObject({ review: { stats: { pagesRead: { total: 5 * 300 + 50 } } } });
  });

  it("reports the busiest month of the year", () => {
    const books = makeFinishedBooks(5, { finishedAt: new Date("2025-06-15T12:00:00Z") });

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { busiestMonth: { month: 6 } } } });
  });
});

describe("buildYearInReview longest streak", () => {
  it("reports the longest run of consecutive reading days in the year", () => {
    const progress = [
      makeProgress("2025-03-01T12:00:00Z", 10),
      makeProgress("2025-03-02T12:00:00Z", 20),
      makeProgress("2025-05-10T12:00:00Z", 30),
      makeProgress("2025-05-11T12:00:00Z", 40),
      makeProgress("2025-05-12T12:00:00Z", 50),
    ];

    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(5), progress }));

    expect(result).toMatchObject({ review: { stats: { longestStreak: { days: 3 } } } });
  });

  it("clips a streak that runs across New Year to the days inside the year", () => {
    const progress = [
      makeProgress("2025-12-30T12:00:00Z", 10),
      makeProgress("2025-12-31T12:00:00Z", 20),
      makeProgress("2026-01-01T12:00:00Z", 30),
      makeProgress("2026-01-02T12:00:00Z", 40),
      makeProgress("2026-01-03T12:00:00Z", 50),
    ];

    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(5), progress }));

    expect(result).toMatchObject({
      review: { stats: { longestStreak: { days: 2, start: "2025-12-30", end: "2025-12-31" } } },
    });
  });

  it("breaks a streak on a day with fewer pages read than the minimum for a streak", () => {
    const progress = [
      makeProgress("2025-03-01T12:00:00Z", 20),
      makeProgress("2025-03-02T12:00:00Z", 25),
      makeProgress("2025-03-03T12:00:00Z", 45),
    ];

    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(5), progress, minimumPagesForStreak: 10 }));

    expect(result).toMatchObject({ review: { stats: { longestStreak: { days: 1 } } } });
  });

  it("buckets reading days in the reader's timezone", () => {
    // 03:00 UTC is still the previous evening in New York, so these are two consecutive local days
    const progress = [makeProgress("2025-03-01T15:00:00Z", 10), makeProgress("2025-03-03T03:00:00Z", 20)];

    const result = buildYearInReview(
      makeInput({
        books: makeFinishedBooks(5),
        progress,
        settings: { timezone: "America/New_York", readingThreshold: READING_THRESHOLD },
      }),
    );

    expect(result).toMatchObject({ review: { stats: { longestStreak: { days: 2 } } } });
  });

  it("leaves the longest streak out when the year has no qualifying reading day", () => {
    const progress = [makeProgress("2024-03-01T12:00:00Z", 10)];

    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(5), progress }));

    assert(result.eligible, "expected an eligible year");
    expect(result.review.stats).not.toHaveProperty("longestStreak");
  });
});

describe("listEligibleYears", () => {
  const settings = { timezone: "UTC", readingThreshold: READING_THRESHOLD };

  it("lists a year that reaches the minimum number of Finished Books", () => {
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

  it("leaves out a year below the minimum number of Finished Books", () => {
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
