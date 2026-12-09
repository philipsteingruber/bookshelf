import { describe, expect, it } from "vitest";

import type { LengthBook } from "./book-length";
import { buildBookLengthStat } from "./book-length";
import { makeFinishedBooks, makeReviewBook, makeReviewInput, READING_THRESHOLD } from "./test-fixtures";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS } from "./year-in-review";

const makeBook = (id: number, pageCount: number, overrides: Partial<LengthBook> = {}): LengthBook => ({
  id,
  title: `Book ${id}`,
  pageCount,
  authors: [{ id: "author-1", name: "Le Guin" }],
  ...overrides,
});

describe("buildBookLengthStat", () => {
  it("reports the Finished Book with the most pages as the longest", () => {
    const books = [makeBook(1, 300), makeBook(2, 900), makeBook(3, 250)];

    expect(buildBookLengthStat(books)?.longest.id).toBe(2);
  });

  it("reports the Finished Book with the fewest pages as the shortest", () => {
    const books = [makeBook(1, 300), makeBook(2, 900), makeBook(3, 250)];

    expect(buildBookLengthStat(books)?.shortest.id).toBe(3);
  });

  it("names a book's authors in their credited order", () => {
    const authors = [
      { id: "author-2", name: "Pratchett" },
      { id: "author-1", name: "Gaiman" },
    ];

    expect(buildBookLengthStat([makeBook(1, 300, { authors })])?.longest.authors).toEqual(["Pratchett", "Gaiman"]);
  });

  it("is absent when there are no Finished Books", () => {
    expect(buildBookLengthStat([])).toBeUndefined();
  });
});

describe("buildYearInReview", () => {
  it("leaves a book below the Reading Threshold out of the shortest Finished Book", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
      makeReviewBook({ id: 99, pageCount: READING_THRESHOLD - 1 }),
    ];

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({ review: { stats: { bookLength: { shortest: { pageCount: 300 } } } } });
  });
});
