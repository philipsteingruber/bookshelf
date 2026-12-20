import { describe, expect, it } from "vitest";

import { buildHighestRatedStat, TOP_RATED_LIMIT } from "./highest-rated";
import { SUMMARY_CARD_FORMAT_SPECS } from "./summary-card-format";
import { makeFinishedBooks, makeReviewBook, makeReviewInput, READING_THRESHOLD } from "./test-fixtures";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS } from "./year-in-review";

type FinishedRatedBook = Parameters<typeof buildHighestRatedStat>[0][number];

const makeBook = (overrides: Partial<FinishedRatedBook> = {}): FinishedRatedBook => ({
  id: 1,
  title: "A Book",
  author: "An Author",
  coverUrl: null,
  rating: null,
  finishedAt: new Date("2025-06-15T12:00:00Z"),
  ...overrides,
});

const ids = (books: { id: number }[]): number[] => books.map((book) => book.id);

describe("buildHighestRatedStat", () => {
  it("returns every Finished Book tied at the year's highest rating", () => {
    const stat = buildHighestRatedStat([
      makeBook({ id: 1, rating: 5 }),
      makeBook({ id: 2, rating: 4 }),
      makeBook({ id: 3, rating: 5 }),
    ]);

    expect(stat?.rating).toBe(5);
    expect(ids(stat?.books ?? []).sort()).toEqual([1, 3]);
  });

  it("ranks a half-star rating above the whole star below it", () => {
    const stat = buildHighestRatedStat([makeBook({ id: 1, rating: 4 }), makeBook({ id: 2, rating: 4.5 })]);

    expect(ids(stat?.books ?? [])).toEqual([2]);
  });

  it("returns no stat when no Finished Book is rated", () => {
    expect(buildHighestRatedStat([makeBook({ id: 1 }), makeBook({ id: 2 })])).toBeUndefined();
  });

  it("orders the top-rated books by rating, highest first", () => {
    const stat = buildHighestRatedStat([
      makeBook({ id: 1, rating: 3 }),
      makeBook({ id: 2, rating: 5 }),
      makeBook({ id: 3, rating: 4 }),
    ]);

    expect(ids(stat?.topRated ?? [])).toEqual([2, 3, 1]);
  });

  it("orders top-rated books tied on rating by most recent finish first", () => {
    const stat = buildHighestRatedStat([
      makeBook({ id: 1, rating: 4, finishedAt: new Date("2025-02-01T12:00:00Z") }),
      makeBook({ id: 2, rating: 4, finishedAt: new Date("2025-09-01T12:00:00Z") }),
      makeBook({ id: 3, rating: 4, finishedAt: new Date("2025-05-01T12:00:00Z") }),
    ]);

    expect(ids(stat?.topRated ?? [])).toEqual([2, 3, 1]);
  });

  it("drops the lowest-rated books from the top-rated list once more books are rated than it holds", () => {
    const keptIds = Array.from({ length: TOP_RATED_LIMIT }, (_, i) => i + 1);
    const books = [
      ...keptIds.map((id) => makeBook({ id, rating: 4 })),
      makeBook({ id: 100, rating: 1 }),
      makeBook({ id: 101, rating: 2 }),
    ];

    const stat = buildHighestRatedStat(books);

    expect(ids(stat?.topRated ?? []).sort((a, b) => a - b)).toEqual(keptIds);
  });

  it("holds enough top-rated books for the Summary Card format with the most covers", () => {
    const mostCovers = Math.max(...Object.values(SUMMARY_CARD_FORMAT_SPECS).map(({ maxCovers }) => maxCovers));
    const books = Array.from({ length: mostCovers + 1 }, (_, i) => makeBook({ id: i + 1, rating: 5 }));

    const stat = buildHighestRatedStat(books);

    expect(stat?.topRated).toHaveLength(mostCovers);
  });

  it("lists fewer top-rated books than the limit when fewer are rated", () => {
    const stat = buildHighestRatedStat([makeBook({ id: 1, rating: 4 }), makeBook({ id: 2, rating: 2 })]);

    expect(ids(stat?.topRated ?? [])).toEqual([1, 2]);
  });
});

describe("buildYearInReview", () => {
  it("leaves the highest-rated stat out when no Finished Book is rated", () => {
    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS) }));

    if (!result.eligible) throw new Error("expected an eligible year");
    expect(result.review.stats).not.toHaveProperty("highestRated");
  });

  it("leaves a rated book below the Reading Threshold out of the highest-rated stat", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { rating: 4 }),
      makeReviewBook({ id: 99, rating: 5, pageCount: READING_THRESHOLD - 1 }),
    ];

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({ review: { stats: { highestRated: { rating: 4 } } } });
  });
});
