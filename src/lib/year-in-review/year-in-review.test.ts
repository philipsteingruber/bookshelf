import { describe, expect, it } from "vitest";

import { createFakeReadingProgressWithBook } from "@/lib/test-utils";

import type { YearInReviewBook, YearInReviewInput } from "./year-in-review";
import { buildYearInReview, listEligibleYears, MINIMUM_FINISHED_BOOKS, parseReviewYear } from "./year-in-review";

const READING_THRESHOLD = 200;
const MINIMUM = MINIMUM_FINISHED_BOOKS;

const makeBook = (overrides: Partial<YearInReviewBook> = {}): YearInReviewBook => ({
  id: 1,
  status: "READ",
  pageCount: 300,
  finishedAt: new Date("2025-06-15T12:00:00Z"),
  title: "A Book",
  author: "Le Guin",
  authors: [{ author: { id: "author-1", name: "Le Guin" } }],
  coverUrl: null,
  rating: null,
  dnfAt: null,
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
  progress: [],
  minimumPagesForStreak: 0,
  ...overrides,
});

describe("buildYearInReview", () => {
  it("reports a year below the minimum Finished Book count as ineligible", () => {
    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(MINIMUM - 1) }));

    expect(result.eligible).toBe(false);
  });

  it("reports the Finished Book count of an eligible year", () => {
    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(MINIMUM + 1) }));

    expect(result).toMatchObject({ eligible: true, review: { stats: { booksFinished: { count: MINIMUM + 1 } } } });
  });

  it("does not count a book finished in a different year", () => {
    const books = [...makeFinishedBooks(MINIMUM), makeBook({ id: 99, finishedAt: new Date("2024-06-15T12:00:00Z") })];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM } } } });
  });

  it("does not count a book with a finish date whose status is not READ", () => {
    const books = [...makeFinishedBooks(MINIMUM), makeBook({ id: 99, status: "DNF" })];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM } } } });
  });

  it("does not count a book below the Reading Threshold", () => {
    const books = [...makeFinishedBooks(MINIMUM), makeBook({ id: 99, pageCount: READING_THRESHOLD - 1 })];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM } } } });
  });

  it("counts a book exactly at the Reading Threshold", () => {
    const books = [...makeFinishedBooks(MINIMUM), makeBook({ id: 99, pageCount: READING_THRESHOLD })];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM + 1 } } } });
  });

  it("assigns a book finished on New Year's Eve in the reader's timezone to the earlier year", () => {
    // 02:00 UTC on New Year's Day 2026 is still New Year's Eve 2025 in New York
    const books = makeFinishedBooks(MINIMUM, { finishedAt: new Date("2026-01-01T02:00:00Z") });

    const result = buildYearInReview(
      makeInput({ books, settings: { timezone: "America/New_York", readingThreshold: READING_THRESHOLD } }),
    );

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM } } } });
  });

  it("does not count a book finished on the previous New Year's Eve in the reader's timezone", () => {
    // 03:00 UTC on New Year's Day 2025 is still New Year's Eve 2024 in New York
    const books = [...makeFinishedBooks(MINIMUM), makeBook({ id: 99, finishedAt: new Date("2025-01-01T03:00:00Z") })];

    const result = buildYearInReview(
      makeInput({ books, settings: { timezone: "America/New_York", readingThreshold: READING_THRESHOLD } }),
    );

    expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM } } } });
  });

  it("reports the goal as met when the Finished Book count reaches it", () => {
    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(MINIMUM), goal: MINIMUM }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { goal: { target: MINIMUM, met: true } } } } });
  });

  it("reports the goal as missed when the Finished Book count falls short of it", () => {
    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(MINIMUM), goal: MINIMUM + 1 }));

    expect(result).toMatchObject({
      review: { stats: { booksFinished: { goal: { target: MINIMUM + 1, met: false } } } },
    });
  });

  it("leaves the goal result out when the year has no goal", () => {
    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(MINIMUM), goal: null }));

    if (!result.eligible) throw new Error("expected an eligible year");
    expect(result.review.stats.booksFinished).not.toHaveProperty("goal");
  });

  it("marks the current year in the reader's timezone as in progress", () => {
    const result = buildYearInReview(
      makeInput({ books: makeFinishedBooks(MINIMUM), now: new Date("2025-09-01T12:00:00Z") }),
    );

    expect(result).toMatchObject({ review: { isInProgress: true } });
  });

  it("marks a past year as complete", () => {
    const result = buildYearInReview(
      makeInput({ books: makeFinishedBooks(MINIMUM), now: new Date("2026-01-02T12:00:00Z") }),
    );

    expect(result).toMatchObject({ review: { isInProgress: false } });
  });

  it("counts Pages Read from books below the Reading Threshold", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM),
      makeBook({ id: 99, status: "READING", pageCount: 100, finishedAt: null }),
    ];
    const progress = [
      createFakeReadingProgressWithBook({
        bookId: 99,
        book: { id: 99, pageCount: 100, title: "A Short Book", finishedAt: null },
        progress: 50,
        createdAt: new Date("2025-04-01T12:00:00Z"),
      }),
    ];

    const result = buildYearInReview(makeInput({ books, progress }));

    expect(result).toMatchObject({ review: { stats: { pagesRead: { total: 1550 } } } });
  });

  it("credits the unlogged remainder of a READ book below the Reading Threshold to Pages Read", () => {
    const shortBook = { id: 99, pageCount: 100, title: "A Short Book", finishedAt: new Date("2025-04-01T12:00:00Z") };
    const books = [...makeFinishedBooks(MINIMUM), makeBook(shortBook)];
    const progress = [
      createFakeReadingProgressWithBook({
        bookId: shortBook.id,
        book: shortBook,
        progress: 40,
        createdAt: new Date("2025-03-01T12:00:00Z"),
      }),
    ];

    const result = buildYearInReview(makeInput({ books, progress }));

    // 1500 from the Finished Books, 40 logged and the 60 left unlogged on the short book.
    expect(result).toMatchObject({ review: { stats: { pagesRead: { total: 1600 } } } });
  });

  it("reports the busiest month by Pages Read", () => {
    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(MINIMUM) }));

    expect(result).toMatchObject({ review: { stats: { busiestMonth: { month: 6 } } } });
  });

  it("leaves a book below the Reading Threshold out of the shortest Finished Book", () => {
    const books = [...makeFinishedBooks(MINIMUM), makeBook({ id: 99, pageCount: READING_THRESHOLD - 1 })];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { bookLength: { shortest: { pageCount: 300 } } } } });
  });

  it("does not credit a top author with a book below the Reading Threshold", () => {
    const by = (id: string, name: string): Pick<YearInReviewBook, "authors"> => ({
      authors: [{ author: { id, name } }],
    });
    const books = [
      makeBook({ id: 1, ...by("author-1", "Le Guin") }),
      makeBook({ id: 2, ...by("author-1", "Le Guin") }),
      makeBook({ id: 3, ...by("author-2", "Pratchett") }),
      makeBook({ id: 4, ...by("author-3", "Banks") }),
      makeBook({ id: 5, ...by("author-4", "Jemisin") }),
      makeBook({ id: 6, pageCount: READING_THRESHOLD - 1, ...by("author-2", "Pratchett") }),
    ];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { topAuthors: { authors: ["Le Guin"] } } } });
  });

  it("leaves the highest-rated stat out when no Finished Book is rated", () => {
    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(MINIMUM) }));

    if (!result.eligible) throw new Error("expected an eligible year");
    expect(result.review.stats).not.toHaveProperty("highestRated");
  });

  it("leaves a rated book below the Reading Threshold out of the highest-rated stat", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM, { rating: 4 }),
      makeBook({ id: 99, rating: 5, pageCount: READING_THRESHOLD - 1 }),
    ];

    const result = buildYearInReview(makeInput({ books }));

    expect(result).toMatchObject({ review: { stats: { highestRated: { rating: 4 } } } });
  });

  it("reports the year's longest reading streak", () => {
    const book = { id: 1, pageCount: 100, title: "A Book", finishedAt: null };
    const progress = ["2025-03-01T12:00:00Z", "2025-03-02T12:00:00Z"].map((createdAt, index) =>
      createFakeReadingProgressWithBook({
        bookId: book.id,
        book,
        createdAt: new Date(createdAt),
        progress: (index + 1) * 10,
      }),
    );

    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(MINIMUM), progress }));

    expect(result).toMatchObject({
      review: { stats: { longestStreak: { days: 2, start: "2025-03-01", end: "2025-03-02" } } },
    });
  });

  it("leaves the longest streak out when the year has no qualifying reading day", () => {
    const result = buildYearInReview(makeInput({ books: makeFinishedBooks(MINIMUM), progress: [] }));

    if (!result.eligible) throw new Error("expected an eligible year");
    expect(result.review.stats).not.toHaveProperty("longestStreak");
  });

  describe("Abandoned Books", () => {
    const abandonedBook = (id: number): YearInReviewBook =>
      makeBook({ id, status: "DNF", finishedAt: null, dnfAt: new Date("2025-03-10T12:00:00Z") });

    it("reports the year's Abandoned Book count", () => {
      const books = [...makeFinishedBooks(MINIMUM), abandonedBook(98), abandonedBook(99)];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { abandoned: { count: 2 } } } });
    });

    it("reports zero Abandoned Books rather than leaving the stat out", () => {
      const result = buildYearInReview(makeInput({ books: makeFinishedBooks(MINIMUM) }));

      expect(result).toMatchObject({ review: { stats: { abandoned: { count: 0 } } } });
    });

    it("never counts an Abandoned Book with a finish date as a Finished Book", () => {
      const books = [
        ...makeFinishedBooks(MINIMUM),
        makeBook({ id: 99, status: "DNF", dnfAt: new Date("2025-03-10T12:00:00Z") }),
      ];

      const result = buildYearInReview(makeInput({ books }));

      expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM } } } });
    });
  });
});

describe("listEligibleYears", () => {
  const settings = { timezone: "UTC", readingThreshold: READING_THRESHOLD };

  it("lists only the years that reach the minimum Finished Book count", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM - 1, { finishedAt: new Date("2024-06-15T12:00:00Z") }),
      ...makeFinishedBooks(MINIMUM, { finishedAt: new Date("2025-06-15T12:00:00Z") }),
    ];

    expect(listEligibleYears(books, settings)).toEqual([2025]);
  });

  it("orders the years most recent first", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM, { finishedAt: new Date("2023-06-15T12:00:00Z") }),
      ...makeFinishedBooks(MINIMUM, { finishedAt: new Date("2025-06-15T12:00:00Z") }),
    ];

    expect(listEligibleYears(books, settings)).toEqual([2025, 2023]);
  });

  it("ignores books that are not Finished Books when counting a year", () => {
    const books = [...makeFinishedBooks(MINIMUM - 1), makeBook({ id: 99, status: "DNF" })];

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
