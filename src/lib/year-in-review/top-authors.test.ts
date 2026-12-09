import { describe, expect, it } from "vitest";

import type { AuthoredBook } from "./top-authors";
import { makeReviewBook, makeReviewInput, READING_THRESHOLD } from "./test-fixtures";
import { buildTopAuthorsStat } from "./top-authors";
import type { YearInReviewBook } from "./year-in-review";
import { buildYearInReview } from "./year-in-review";

const bookBy = (...names: string[]): AuthoredBook => ({
  authors: names.map((name) => ({ id: `author-${name}`, name })),
});

describe("buildTopAuthorsStat", () => {
  it("reports the author with the most Finished Books", () => {
    const books = [bookBy("Le Guin"), bookBy("Le Guin"), bookBy("Pratchett")];

    expect(buildTopAuthorsStat(books)?.authors).toEqual(["Le Guin"]);
  });

  it("is absent when no author has more than one Finished Book", () => {
    const books = [bookBy("Le Guin"), bookBy("Pratchett")];

    expect(buildTopAuthorsStat(books)).toBeUndefined();
  });

  it("lists every author tied at the highest count in alphabetical order", () => {
    const books = [bookBy("Pratchett"), bookBy("Le Guin"), bookBy("Pratchett"), bookBy("Le Guin"), bookBy("Banks")];

    expect(buildTopAuthorsStat(books)?.authors).toEqual(["Le Guin", "Pratchett"]);
  });

  it("credits a co-written book to each of its authors", () => {
    const books = [bookBy("Pratchett", "Gaiman"), bookBy("Gaiman"), bookBy("Pratchett")];

    expect(buildTopAuthorsStat(books)?.authors).toEqual(["Gaiman", "Pratchett"]);
  });

  it("reports how many Finished Books the top author has", () => {
    const books = [bookBy("Le Guin"), bookBy("Le Guin"), bookBy("Le Guin"), bookBy("Pratchett")];

    expect(buildTopAuthorsStat(books)?.bookCount).toBe(3);
  });

  it("keeps apart two authors who share a name", () => {
    const namesake = (id: string): AuthoredBook => ({ authors: [{ id, name: "John Smith" }] });
    const books = [namesake("a"), namesake("b"), bookBy("Le Guin"), bookBy("Le Guin")];

    expect(buildTopAuthorsStat(books)?.authors).toEqual(["Le Guin"]);
  });
});

describe("topAuthorsStat", () => {
  it("does not credit a top author with a book below the Reading Threshold", () => {
    const by = (id: string, name: string): Pick<YearInReviewBook, "authors"> => ({
      authors: [{ author: { id, name } }],
    });
    const books = [
      makeReviewBook({ id: 1, ...by("author-1", "Le Guin") }),
      makeReviewBook({ id: 2, ...by("author-1", "Le Guin") }),
      makeReviewBook({ id: 3, ...by("author-2", "Pratchett") }),
      makeReviewBook({ id: 4, ...by("author-3", "Banks") }),
      makeReviewBook({ id: 5, ...by("author-4", "Jemisin") }),
      makeReviewBook({ id: 6, pageCount: READING_THRESHOLD - 1, ...by("author-2", "Pratchett") }),
    ];

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({ review: { stats: { topAuthors: { authors: ["Le Guin"] } } } });
  });
});
