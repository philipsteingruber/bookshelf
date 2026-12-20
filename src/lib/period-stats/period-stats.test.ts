import { describe, expect, it } from "vitest";

import { makeReviewBook, makeReviewInput, makeReviewProgress } from "@/lib/year-in-review/test-fixtures";
import { buildYearInReview } from "@/lib/year-in-review/year-in-review";

import type { PeriodStatsBook, PeriodStatsInput, PeriodStatsProgress } from "./period-stats";
import { buildPeriodStats, listPastReadingYears } from "./period-stats";

const READING_THRESHOLD = 200;
const STOCKHOLM = "Europe/Stockholm";

const makeBook = (overrides: Partial<PeriodStatsBook> = {}): PeriodStatsBook => ({
  id: 1,
  status: "READ",
  pageCount: 300,
  finishedAt: new Date("2025-03-15T12:00:00Z"),
  rating: null,
  authors: [{ id: "author-le-guin", name: "Le Guin" }],
  genres: [],
  privacyMode: "AUTOMATIC",
  ...overrides,
});

const makeProgress = (overrides: Partial<PeriodStatsProgress> = {}): PeriodStatsProgress => ({
  bookId: 1,
  progress: 50,
  kind: "PROGRESS",
  createdAt: new Date("2025-03-10T12:00:00Z"),
  ...overrides,
});

const MARCH_2025 = { from: "2025-03-01", to: "2025-03-31" };

const makeInput = (overrides: Partial<PeriodStatsInput> = {}): PeriodStatsInput => ({
  books: [],
  progress: [],
  selection: MARCH_2025,
  genres: [],
  now: new Date("2026-12-20T12:00:00Z"),
  settings: { timezone: STOCKHOLM, readingThreshold: READING_THRESHOLD },
  ...overrides,
});

const finishedCount = (books: PeriodStatsBook[]): number => buildPeriodStats(makeInput({ books })).booksFinished;

describe("buildPeriodStats", () => {
  describe("books finished", () => {
    it("counts a book finished on the Period's first day in the reader's timezone", () => {
      // 23:30 UTC on 28 February is already 1 March in Stockholm
      expect(finishedCount([makeBook({ finishedAt: new Date("2025-02-28T23:30:00Z") })])).toBe(1);
    });

    it("counts a book finished on the Period's last day in the reader's timezone", () => {
      expect(finishedCount([makeBook({ finishedAt: new Date("2025-03-31T21:30:00Z") })])).toBe(1);
    });

    it("leaves out a book finished the day before the Period", () => {
      expect(finishedCount([makeBook({ finishedAt: new Date("2025-02-28T22:30:00Z") })])).toBe(0);
    });

    it("leaves out a book finished the day after the Period", () => {
      // 22:30 UTC on 31 March is already 1 April in Stockholm (summer time)
      expect(finishedCount([makeBook({ finishedAt: new Date("2025-03-31T22:30:00Z") })])).toBe(0);
    });

    it("leaves out a READ book below the Reading Threshold", () => {
      expect(finishedCount([makeBook({ pageCount: READING_THRESHOLD - 1 })])).toBe(0);
    });

    it("leaves out a Private Book", () => {
      expect(finishedCount([makeBook({ privacyMode: "PRIVATE" })])).toBe(0);
    });

    it("counts only books with one of the chosen Genres when filtering by Genre", () => {
      const books = [
        makeBook({ id: 1, genres: [{ name: "Fantasy", isPrivate: false }] }),
        makeBook({ id: 2, genres: [{ name: "Horror", isPrivate: false }] }),
        makeBook({ id: 3, genres: [{ name: "Romance", isPrivate: false }] }),
      ];

      expect(buildPeriodStats(makeInput({ books, genres: ["Fantasy", "Horror"] })).booksFinished).toBe(2);
    });
  });

  describe("Pages Read", () => {
    it("credits pages from progress recorded within the Period", () => {
      const books = [makeBook({ status: "READING", finishedAt: null })];
      const progress = [
        makeProgress({ progress: 10, createdAt: new Date("2025-02-20T12:00:00Z") }),
        makeProgress({ progress: 50, createdAt: new Date("2025-03-10T12:00:00Z") }),
      ];

      // 10% → 50% of 300 pages, credited in March; the first 10% fell in February
      expect(buildPeriodStats(makeInput({ books, progress })).pagesRead).toBe(120);
    });

    it("credits a READ book's unlogged pages on its finish day", () => {
      const books = [makeBook()];
      const progress = [makeProgress({ progress: 50, createdAt: new Date("2025-02-20T12:00:00Z") })];

      expect(buildPeriodStats(makeInput({ books, progress })).pagesRead).toBe(150);
    });

    it("counts the pages of a READ book below the Reading Threshold", () => {
      const books = [makeBook({ pageCount: 100 })];

      expect(buildPeriodStats(makeInput({ books })).pagesRead).toBe(100);
    });

    it("leaves out a Private Book's pages", () => {
      const books = [makeBook({ privacyMode: "PRIVATE", status: "READING", finishedAt: null })];

      expect(buildPeriodStats(makeInput({ books, progress: [makeProgress()] })).pagesRead).toBe(0);
    });

    it("counts only pages in books with one of the chosen Genres when filtering by Genre", () => {
      const books = [
        makeBook({ id: 1, status: "READING", finishedAt: null, genres: [{ name: "Fantasy", isPrivate: false }] }),
        makeBook({ id: 2, status: "READING", finishedAt: null, genres: [{ name: "Horror", isPrivate: false }] }),
      ];
      const progress = [makeProgress({ bookId: 1 }), makeProgress({ bookId: 2, progress: 10 })];

      expect(buildPeriodStats(makeInput({ books, progress, genres: ["Fantasy"] })).pagesRead).toBe(150);
    });
  });

  describe("average rating", () => {
    it("averages the ratings of the rated Finished Books", () => {
      const books = [makeBook({ id: 1, rating: 4 }), makeBook({ id: 2, rating: 3.5 }), makeBook({ id: 3 })];

      expect(buildPeriodStats(makeInput({ books })).averageRating).toBe(3.75);
    });

    it("is absent when no Finished Book is rated", () => {
      expect(buildPeriodStats(makeInput({ books: [makeBook()] })).averageRating).toBeUndefined();
    });
  });

  describe("Top Authors", () => {
    it("is absent when no author has more than one Finished Book", () => {
      const books = [makeBook({ id: 1 }), makeBook({ id: 2, authors: [{ id: "author-banks", name: "Banks" }] })];

      expect(buildPeriodStats(makeInput({ books })).topAuthors).toBeUndefined();
    });

    it("names the author with the most Finished Books", () => {
      const books = [makeBook({ id: 1 }), makeBook({ id: 2 })];

      expect(buildPeriodStats(makeInput({ books })).topAuthors?.authors).toEqual(["Le Guin"]);
    });
  });

  describe("Top Genres", () => {
    it("ranks every Genre of the matching books while a Genre filter is on", () => {
      const genres = [
        { name: "Fantasy", isPrivate: false },
        { name: "Classics", isPrivate: false },
      ];

      const stats = buildPeriodStats(makeInput({ books: [makeBook({ genres })], genres: ["Fantasy"] }));

      expect(stats.topGenres?.genres.map(({ name }) => name)).toEqual(["Classics", "Fantasy"]);
    });
  });

  describe("finished books chart", () => {
    it("charts the last year month by month", () => {
      const books = [makeBook({ finishedAt: new Date("2026-06-15T12:00:00Z") })];

      const stats = buildPeriodStats(makeInput({ books, selection: "last-12-months" }));

      expect(stats.finishedBooksChart?.granularity).toBe("month");
    });

    it("starts the monthly bars at the Period's first month", () => {
      const stats = buildPeriodStats(
        makeInput({ books: [makeBook()], selection: { from: "2025-01-15", to: "2025-06-30" } }),
      );

      expect(stats.finishedBooksChart?.bars.map(({ key }) => key)).toEqual([
        "2025-01",
        "2025-02",
        "2025-03",
        "2025-04",
        "2025-05",
        "2025-06",
      ]);
    });

    it("counts each Finished Book in the month it was finished", () => {
      const stats = buildPeriodStats(
        makeInput({ books: [makeBook()], selection: { from: "2025-02-01", to: "2025-04-30" } }),
      );

      expect(stats.finishedBooksChart?.bars.map(({ value }) => value)).toEqual([0, 1, 0]);
    });

    it("draws a bar per year for All time when the reading spans more than two years", () => {
      const books = [
        makeBook({ id: 1, finishedAt: new Date("2022-05-01T12:00:00Z") }),
        makeBook({ id: 2, finishedAt: new Date("2025-03-15T12:00:00Z") }),
      ];

      const stats = buildPeriodStats(makeInput({ books, selection: "all-time" }));

      expect(stats.finishedBooksChart).toEqual({
        granularity: "year",
        bars: [
          { key: "2022", value: 1 },
          { key: "2023", value: 0 },
          { key: "2024", value: 0 },
          { key: "2025", value: 1 },
          { key: "2026", value: 0 },
        ],
      });
    });

    it("is absent when the Period has no Finished Books", () => {
      const stats = buildPeriodStats(makeInput({ books: [], selection: { from: "2025-01-01", to: "2025-06-30" } }));

      expect(stats.finishedBooksChart).toBeUndefined();
    });

    it("is absent for a Period of a month or less", () => {
      expect(buildPeriodStats(makeInput({ books: [makeBook()] })).finishedBooksChart).toBeUndefined();
    });
  });

  describe("Pages Read chart", () => {
    const readingBook = makeBook({ status: "READING", finishedAt: null });

    it("charts a Period of a month or less day by day", () => {
      const stats = buildPeriodStats(
        makeInput({
          books: [readingBook],
          progress: [makeProgress()],
          selection: { from: "2025-03-09", to: "2025-03-11" },
        }),
      );

      expect(stats.pagesReadChart?.bars.map(({ key }) => key)).toEqual(["2025-03-09", "2025-03-10", "2025-03-11"]);
    });

    it("credits each day's Pages Read to that day's bar", () => {
      const stats = buildPeriodStats(
        makeInput({
          books: [readingBook],
          progress: [makeProgress()],
          selection: { from: "2025-03-09", to: "2025-03-11" },
        }),
      );

      expect(stats.pagesReadChart?.bars.map(({ value }) => value)).toEqual([0, 150, 0]);
    });

    it("charts a Period of a month or less day by day across a month boundary", () => {
      const stats = buildPeriodStats(
        makeInput({
          books: [readingBook],
          progress: [makeProgress()],
          selection: { from: "2025-02-15", to: "2025-03-15" },
        }),
      );

      expect(stats.pagesReadChart?.granularity).toBe("day");
    });

    it("charts a Period longer than a month month by month", () => {
      const stats = buildPeriodStats(
        makeInput({
          books: [readingBook],
          progress: [makeProgress()],
          selection: { from: "2025-02-15", to: "2025-03-31" },
        }),
      );

      expect(stats.pagesReadChart).toEqual({
        granularity: "month",
        bars: [
          { key: "2025-02", value: 0 },
          { key: "2025-03", value: 150 },
        ],
      });
    });

    it("is present when pages were read but nothing was finished", () => {
      const stats = buildPeriodStats(makeInput({ books: [readingBook], progress: [makeProgress()] }));

      expect(stats.pagesReadChart).toBeDefined();
    });

    it("is absent when no pages were read in the Period", () => {
      expect(buildPeriodStats(makeInput({ books: [readingBook] })).pagesReadChart).toBeUndefined();
    });
  });

  describe("Period", () => {
    it("starts All time on the reader's first reading day", () => {
      const books = [makeBook({ status: "READING", finishedAt: null })];
      const progress = [makeProgress({ createdAt: new Date("2019-07-04T12:00:00Z") })];

      expect(buildPeriodStats(makeInput({ books, progress, selection: "all-time" })).period.from).toBe("2019-07-04");
    });

    it("ends a Period running past today on today in the reader's timezone", () => {
      const stats = buildPeriodStats(
        makeInput({ selection: { from: "2026-12-01", to: "2027-01-31" }, now: new Date("2026-12-20T23:30:00Z") }),
      );

      expect(stats.period.to).toBe("2026-12-21");
    });
  });

  describe("a past calendar year without a Genre filter", () => {
    const books = [
      ...Array.from({ length: 5 }, (_, index) =>
        makeReviewBook({
          id: index + 1,
          finishedAt: new Date(`2025-0${index + 1}-10T12:00:00Z`),
          genres: [{ name: index % 2 === 0 ? "Fantasy" : "Horror", isPrivate: false }],
        }),
      ),
      makeReviewBook({ id: 6, finishedAt: new Date("2024-12-31T23:30:00Z") }),
      makeReviewBook({ id: 7, status: "READING", finishedAt: null }),
    ];
    const progress = [
      makeReviewProgress({
        book: { id: 7, pageCount: 300, title: "Unfinished", finishedAt: null, status: "READING" },
        progress: 40,
        createdAt: new Date("2025-08-01T12:00:00Z"),
      }),
    ];
    const settings = { timezone: STOCKHOLM, readingThreshold: READING_THRESHOLD };
    const result = buildYearInReview(makeReviewInput({ year: 2025, books, progress, settings }));
    if (!result.eligible) throw new Error("The fixture year needs a Year in Review");
    const review = result.review.stats;
    const stats = buildPeriodStats(makeInput({ books, progress, selection: 2025, settings }));

    it("finishes as many books as that year's Year in Review", () => {
      expect(stats.booksFinished).toBe(review.booksFinished.count);
    });

    it("reads as many pages as that year's Year in Review", () => {
      expect(stats.pagesRead).toBe(review.pagesRead.total);
    });

    it("has the same Top Authors as that year's Year in Review", () => {
      expect(stats.topAuthors).toEqual(review.topAuthors);
    });

    it("has the same Top Genres as that year's Year in Review", () => {
      expect(stats.topGenres).toEqual(review.topGenres);
    });
  });
});

describe("listPastReadingYears", () => {
  const now = new Date("2026-12-20T12:00:00Z");

  it("lists the past years with reading in them, newest first", () => {
    const books = [
      makeBook({ id: 1, finishedAt: new Date("2023-05-01T12:00:00Z") }),
      makeBook({ id: 2, status: "READING", finishedAt: null }),
    ];
    const progress = [makeProgress({ bookId: 2, createdAt: new Date("2025-02-01T12:00:00Z") })];

    expect(listPastReadingYears({ books, progress, now, timezone: STOCKHOLM })).toEqual([2025, 2023]);
  });

  it("leaves out the current year", () => {
    const books = [makeBook({ finishedAt: new Date("2026-05-01T12:00:00Z") })];

    expect(listPastReadingYears({ books, progress: [], now, timezone: STOCKHOLM })).toEqual([]);
  });

  it("leaves out years whose only reading is in Private Books", () => {
    const books = [makeBook({ privacyMode: "PRIVATE" })];

    expect(listPastReadingYears({ books, progress: [], now, timezone: STOCKHOLM })).toEqual([]);
  });
});
