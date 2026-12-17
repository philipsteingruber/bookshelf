import { describe, expect, it } from "vitest";

import {
  makeFinishedBooks,
  makeReviewBook,
  makeReviewInput,
  makeReviewProgress,
  READING_THRESHOLD,
} from "./test-fixtures";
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
    const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS), makeReviewBook({ id: 99, status: "DNF" })];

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

  describe("with Private Books", () => {
    it("does not count a Private Book as a Finished Book", () => {
      const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS), makeReviewBook({ id: 99, privacyMode: "PRIVATE" })];

      const result = buildYearInReview(makeReviewInput({ books }));

      expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS } } } });
    });

    it("does not count an Automatic book with a Private Genre as a Finished Book", () => {
      const books = [
        ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
        makeReviewBook({ id: 99, privacyMode: "AUTOMATIC", genres: [{ name: "Erotica", isPrivate: true }] }),
      ];

      const result = buildYearInReview(makeReviewInput({ books }));

      expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS } } } });
    });

    it("counts a book marked Public despite a Private Genre as a Finished Book", () => {
      const books = [
        ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
        makeReviewBook({ id: 99, privacyMode: "PUBLIC", genres: [{ name: "Erotica", isPrivate: true }] }),
      ];

      const result = buildYearInReview(makeReviewInput({ books }));

      expect(result).toMatchObject({ review: { stats: { booksFinished: { count: MINIMUM_FINISHED_BOOKS + 1 } } } });
    });

    it("reports a year as ineligible when Private Books are all that lift it to the minimum", () => {
      const books = [
        ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS - 1),
        makeReviewBook({ id: 99, privacyMode: "PRIVATE" }),
      ];

      const result = buildYearInReview(makeReviewInput({ books }));

      expect(result.eligible).toBe(false);
    });

    it("does not let a Private Book meet the reading goal", () => {
      const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS), makeReviewBook({ id: 99, privacyMode: "PRIVATE" })];

      const result = buildYearInReview(makeReviewInput({ books, goal: MINIMUM_FINISHED_BOOKS + 1 }));

      expect(result).toMatchObject({
        review: { stats: { booksFinished: { goal: { target: MINIMUM_FINISHED_BOOKS + 1, met: false } } } },
      });
    });

    it("does not credit the pages left unlogged on a finished Private Book to Pages Read", () => {
      // makeFinishedBooks' books are 300 pages each, credited in full on their finish date
      const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS), makeReviewBook({ id: 99, privacyMode: "PRIVATE" })];

      const result = buildYearInReview(makeReviewInput({ books }));

      expect(result).toMatchObject({ review: { stats: { pagesRead: { total: MINIMUM_FINISHED_BOOKS * 300 } } } });
    });

    it("does not credit progress logged on a Private Book to Pages Read", () => {
      const book = {
        id: 99,
        pageCount: 100,
        title: "A Private Book",
        finishedAt: null,
        status: "READING" as const,
        privacyMode: "PRIVATE" as const,
      };
      const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS), makeReviewBook({ ...book, status: "READING" })];
      const progress = [makeReviewProgress({ book, progress: 50, createdAt: new Date("2025-04-01T12:00:00Z") })];

      const result = buildYearInReview(makeReviewInput({ books, progress }));

      expect(result).toMatchObject({ review: { stats: { pagesRead: { total: MINIMUM_FINISHED_BOOKS * 300 } } } });
    });

    it("picks the busiest month without the pages read on a Private Book", () => {
      // The Finished Books are all credited in June; the Private Book's pages would make March busiest
      const book = {
        id: 99,
        pageCount: 5000,
        title: "A Private Book",
        finishedAt: null,
        status: "READING" as const,
        privacyMode: "PRIVATE" as const,
      };
      const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS), makeReviewBook({ ...book, status: "READING" })];
      const progress = [makeReviewProgress({ book, progress: 100, createdAt: new Date("2025-03-01T12:00:00Z") })];

      const result = buildYearInReview(makeReviewInput({ books, progress }));

      expect(result).toMatchObject({ review: { stats: { busiestMonth: { month: 6 } } } });
    });

    it("does not report a Private Book as the year's longest book", () => {
      const books = [
        ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
        makeReviewBook({ id: 99, pageCount: 900, privacyMode: "PRIVATE" }),
      ];

      const result = buildYearInReview(makeReviewInput({ books }));

      if (!result.eligible) throw new Error("expected an eligible year");
      expect(result.review.stats.bookLength?.longest.id).not.toBe(99);
    });

    it("does not report a Private Book as the year's shortest book", () => {
      const books = [
        ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
        makeReviewBook({ id: 99, pageCount: READING_THRESHOLD, privacyMode: "PRIVATE" }),
      ];

      const result = buildYearInReview(makeReviewInput({ books }));

      if (!result.eligible) throw new Error("expected an eligible year");
      expect(result.review.stats.bookLength?.shortest.id).not.toBe(99);
    });

    it("does not credit a Top Author with a Private Book", () => {
      const by = (id: string, name: string): { authors: { id: string; name: string }[] } => ({
        authors: [{ id, name }],
      });
      const books = [
        makeReviewBook({ id: 1, ...by("author-1", "Le Guin") }),
        makeReviewBook({ id: 2, ...by("author-1", "Le Guin") }),
        makeReviewBook({ id: 3, ...by("author-2", "Pratchett") }),
        makeReviewBook({ id: 4, ...by("author-3", "Banks") }),
        makeReviewBook({ id: 5, ...by("author-4", "Jemisin") }),
        makeReviewBook({ id: 6, privacyMode: "PRIVATE", ...by("author-2", "Pratchett") }),
        makeReviewBook({ id: 7, privacyMode: "PRIVATE", ...by("author-2", "Pratchett") }),
      ];

      const result = buildYearInReview(makeReviewInput({ books }));

      expect(result).toMatchObject({ review: { stats: { topAuthors: { authors: ["Le Guin"] } } } });
    });

    it("leaves a rated Private Book out of the highest-rated stat", () => {
      const books = [
        ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { rating: 4 }),
        makeReviewBook({ id: 99, rating: 5, privacyMode: "PRIVATE" }),
      ];

      const result = buildYearInReview(makeReviewInput({ books }));

      expect(result).toMatchObject({ review: { stats: { highestRated: { rating: 4 } } } });
    });

    it("does not count a Private Book as an Abandoned Book", () => {
      const book = {
        id: 99,
        status: "DNF" as const,
        pageCount: 300,
        title: "A Private Book",
        finishedAt: null,
        privacyMode: "PRIVATE" as const,
      };
      const progress = [makeReviewProgress({ book, kind: "ABANDONMENT", createdAt: new Date("2025-03-10T12:00:00Z") })];

      const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS), progress }));

      expect(result).toMatchObject({ review: { stats: { abandoned: { count: 0 } } } });
    });

    it("leaves the longest streak out when its reading days were all on a Private Book", () => {
      const book = {
        id: 99,
        pageCount: 100,
        title: "A Private Book",
        finishedAt: null,
        status: "READING" as const,
        privacyMode: "PRIVATE" as const,
      };
      const progress = ["2025-03-01T12:00:00Z", "2025-03-02T12:00:00Z"].map((createdAt, index) =>
        makeReviewProgress({ book, createdAt: new Date(createdAt), progress: (index + 1) * 10 }),
      );
      const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS), makeReviewBook({ ...book, status: "READING" })];

      const result = buildYearInReview(makeReviewInput({ books, progress }));

      if (!result.eligible) throw new Error("expected an eligible year");
      expect(result.review.stats).not.toHaveProperty("longestStreak");
    });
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

  it("keeps a year eligible when marking its sixth Finished Book private leaves the minimum", () => {
    const books = [...makeFinishedBooks(MINIMUM_FINISHED_BOOKS), makeReviewBook({ id: 99, privacyMode: "PRIVATE" })];

    expect(listEligibleYears(books, settings)).toEqual([2025]);
  });

  it("drops a year whose fifth Finished Book is marked private", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS - 1),
      makeReviewBook({ id: 99, privacyMode: "PRIVATE" }),
    ];

    expect(listEligibleYears(books, settings)).toEqual([]);
  });

  it("does not count an Automatic book with a Private Genre toward a year", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS - 1),
      makeReviewBook({ id: 99, genres: [{ name: "Erotica", isPrivate: true }] }),
    ];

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
