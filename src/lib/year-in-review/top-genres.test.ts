import { describe, expect, it } from "vitest";

import { makeFinishedBooks, makeReviewBook, makeReviewInput } from "./test-fixtures";
import type { GenredBook } from "./top-genres";
import { buildTopGenresStat } from "./top-genres";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS } from "./year-in-review";

const bookIn = (...names: string[]): GenredBook => ({
  genres: names.map((name) => ({ name, isPrivate: false })),
});

describe("buildTopGenresStat", () => {
  it("ranks Genres by how many Finished Books have them, most first", () => {
    const books = [bookIn("Fantasy"), bookIn("Science Fiction"), bookIn("Science Fiction")];

    expect(buildTopGenresStat(books)?.genres.map(({ name }) => name)).toEqual(["Science Fiction", "Fantasy"]);
  });

  it("drops the lower-ranked Genres beyond the stat's cap", () => {
    const books = [
      bookIn("Fantasy", "Horror"),
      bookIn("Fantasy", "Mystery"),
      bookIn("Fantasy", "Horror", "Romance"),
      bookIn("Science Fiction", "Mystery", "Horror"),
    ];

    expect(buildTopGenresStat(books)?.genres.map(({ name }) => name)).toEqual(["Fantasy", "Horror", "Mystery"]);
  });

  it("orders Genres tied on count by name", () => {
    const books = [bookIn("Science Fiction"), bookIn("Mystery"), bookIn("Fantasy")];

    expect(buildTopGenresStat(books)?.genres.map(({ name }) => name)).toEqual([
      "Fantasy",
      "Mystery",
      "Science Fiction",
    ]);
  });

  it("cuts Genres tied for the last place by name", () => {
    const books = [bookIn("Fantasy", "Horror"), bookIn("Fantasy", "Science Fiction", "Mystery", "Romance")];

    expect(buildTopGenresStat(books)?.genres.map(({ name }) => name)).toEqual(["Fantasy", "Horror", "Mystery"]);
  });

  it("reports how many Finished Books have each Genre", () => {
    const books = [bookIn("Fantasy"), bookIn("Fantasy", "Horror")];

    expect(buildTopGenresStat(books)?.genres.map(({ bookCount }) => bookCount)).toEqual([2, 1]);
  });

  it("never counts a Private Genre", () => {
    const books = [
      { genres: [{ name: "Erotica", isPrivate: true }] },
      { genres: [{ name: "Erotica", isPrivate: true }] },
      bookIn("Fantasy"),
    ];

    expect(buildTopGenresStat(books)?.genres.map(({ name }) => name)).toEqual(["Fantasy"]);
  });

  it("is absent when no Finished Book has a Genre", () => {
    expect(buildTopGenresStat([bookIn(), bookIn()])).toBeUndefined();
  });

  it("is absent when every Genre of the Finished Books is private", () => {
    const books = [{ genres: [{ name: "Erotica", isPrivate: true }] }];

    expect(buildTopGenresStat(books)).toBeUndefined();
  });
});

describe("buildYearInReview", () => {
  const fantasy = { name: "Fantasy", isPrivate: false };
  const horror = { name: "Horror", isPrivate: false };
  const erotica = { name: "Erotica", isPrivate: true };

  it("reports the Top Genres of the year's Finished Books", () => {
    const books = makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { genres: [fantasy] });

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({
      review: { stats: { topGenres: { genres: [{ name: "Fantasy", bookCount: MINIMUM_FINISHED_BOOKS }] } } },
    });
  });

  it("leaves out a Private Genre of a book the reader marked public", () => {
    const books = makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { privacyMode: "PUBLIC", genres: [erotica, horror] });

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({
      review: { stats: { topGenres: { genres: [{ name: "Horror", bookCount: MINIMUM_FINISHED_BOOKS }] } } },
    });
  });

  it("does not count the Genres of a Private Book", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { genres: [fantasy] }),
      makeReviewBook({ id: 100, privacyMode: "PRIVATE", genres: [horror] }),
    ];

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({
      review: { stats: { topGenres: { genres: [{ name: "Fantasy", bookCount: MINIMUM_FINISHED_BOOKS }] } } },
    });
  });

  it("leaves the stat out when no Finished Book has a Genre", () => {
    const books = makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { genres: [] });

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result.eligible && result.review.stats).not.toHaveProperty("topGenres");
  });
});
