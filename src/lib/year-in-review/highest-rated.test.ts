import { describe, expect, it } from "vitest";

import type { HighestRatedStat } from "./highest-rated";
import type { YearInReviewBook, YearInReviewInput } from "./year-in-review";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS } from "./year-in-review";

const READING_THRESHOLD = 200;

const makeBook = (overrides: Partial<YearInReviewBook> = {}): YearInReviewBook => ({
  id: 1,
  status: "READ",
  pageCount: 300,
  finishedAt: new Date("2025-06-15T12:00:00Z"),
  title: "A Book",
  author: "An Author",
  authors: [],
  coverUrl: null,
  rating: null,
  dnfAt: null,
  ...overrides,
});

/** Unrated Finished Books that make the year eligible without affecting the rating stats. */
const makeUnratedFiller = (): YearInReviewBook[] =>
  Array.from({ length: MINIMUM_FINISHED_BOOKS }, (_, index) => makeBook({ id: 1000 + index }));

const buildHighestRated = (books: YearInReviewBook[]): HighestRatedStat | undefined => {
  const input: YearInReviewInput = {
    year: 2025,
    now: new Date("2026-03-01T12:00:00Z"),
    books: [...makeUnratedFiller(), ...books],
    goal: null,
    settings: { timezone: "UTC", readingThreshold: READING_THRESHOLD },
    progress: [],
    minimumPagesForStreak: 0,
  };
  const result = buildYearInReview(input);
  if (!result.eligible) throw new Error("Expected an eligible year");
  return result.review.stats.highestRated;
};

const ids = (books: { id: number }[]): number[] => books.map((book) => book.id);

describe("highest-rated stat", () => {
  it("returns every Finished Book tied at the year's highest rating", () => {
    const stat = buildHighestRated([
      makeBook({ id: 1, rating: 5 }),
      makeBook({ id: 2, rating: 4 }),
      makeBook({ id: 3, rating: 5 }),
    ]);

    expect(stat?.rating).toBe(5);
    expect(ids(stat?.books ?? []).sort()).toEqual([1, 3]);
  });

  it("leaves the stat out when no Finished Book is rated", () => {
    expect(buildHighestRated([])).toBeUndefined();
  });

  it("ignores a rated book below the Reading Threshold", () => {
    const stat = buildHighestRated([
      makeBook({ id: 1, rating: 4 }),
      makeBook({ id: 2, rating: 5, pageCount: READING_THRESHOLD - 1 }),
    ]);

    expect(ids(stat?.books ?? [])).toEqual([1]);
  });
  it("orders the top-rated books by rating, highest first", () => {
    const stat = buildHighestRated([
      makeBook({ id: 1, rating: 3 }),
      makeBook({ id: 2, rating: 5 }),
      makeBook({ id: 3, rating: 4 }),
    ]);

    expect(ids(stat?.topRated ?? [])).toEqual([2, 3, 1]);
  });

  it("orders top-rated books tied on rating by most recent finish first", () => {
    const stat = buildHighestRated([
      makeBook({ id: 1, rating: 4, finishedAt: new Date("2025-02-01T12:00:00Z") }),
      makeBook({ id: 2, rating: 4, finishedAt: new Date("2025-09-01T12:00:00Z") }),
      makeBook({ id: 3, rating: 4, finishedAt: new Date("2025-05-01T12:00:00Z") }),
    ]);

    expect(ids(stat?.topRated ?? [])).toEqual([2, 3, 1]);
  });

  it("drops the lowest-rated books from the top-rated list once more books are rated than it holds", () => {
    const books = [5, 1, 4, 2, 3, 5, 4].map((rating, index) => makeBook({ id: index + 1, rating }));

    const stat = buildHighestRated(books);

    expect(ids(stat?.topRated ?? []).sort()).toEqual([1, 3, 5, 6, 7]);
  });

  it("lists fewer top-rated books than the limit when fewer are rated", () => {
    const stat = buildHighestRated([makeBook({ id: 1, rating: 4 }), makeBook({ id: 2, rating: 2 })]);

    expect(ids(stat?.topRated ?? [])).toEqual([1, 2]);
  });
});
