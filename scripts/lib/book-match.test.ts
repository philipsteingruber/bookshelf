import { describe, expect, it } from "vitest";

import { createBookMatcher, type MatchableBook } from "./book-match";

interface TestBook extends MatchableBook {
  id: number;
}

function book(id: number, overrides: Partial<TestBook> = {}): TestBook {
  return { id, title: `Tide ${id}`, author: "Ada Marsh", isbn: null, absItemId: null, ...overrides };
}

// The id of the book found, "ambiguous", or null.
function matchedId(books: TestBook[], item: Partial<MatchableBook>): number | string | null {
  const match = createBookMatcher(books)({
    absItemId: "li_1",
    title: "Saltmarch",
    author: "Ada Marsh",
    isbn: null,
    ...item,
  });
  return match === null || match === "ambiguous" ? match : match.book.id;
}

describe("createBookMatcher", () => {
  it("finds the linked book after its title has changed", () => {
    expect(matchedId([book(1, { absItemId: "li_1" })], { title: "Another Title" })).toBe(1);
  });

  it("prefers the linked book over one with the same ISBN", () => {
    const books = [book(1, { absItemId: "li_1" }), book(2, { isbn: "9780000000001" })];
    expect(matchedId(books, { isbn: "9780000000001" })).toBe(1);
  });

  it("finds a book linked to another item with the same title", () => {
    expect(matchedId([book(1, { title: "Saltmarch", absItemId: "li_other" })], {})).toBe(1);
  });

  it("doesn't choose between two books with the same title", () => {
    const books = [book(1, { title: "Saltmarch" }), book(2, { title: "Saltmarch" })];
    expect(matchedId(books, {})).toBe("ambiguous");
  });

  it("tells books with the same title apart by their number in the series", () => {
    const books = [1, 2].map((n) => book(n, { title: "Saltmarch", series: { name: "Tides" }, seriesIndex: n }));
    expect(matchedId(books, { seriesName: "Tides", seriesIndex: 2 })).toBe(2);
  });

  it("finds a book that has the same title in another series", () => {
    const books = [book(1, { title: "Saltmarch", series: { name: "The Ada Marsh Collection" }, seriesIndex: 9 })];
    expect(matchedId(books, { seriesName: "Tides", seriesIndex: 2 })).toBe(1);
  });

  it("ignores a subtitle that only the source has", () => {
    expect(matchedId([book(1, { title: "Saltmarch" })], { title: "Saltmarch: A Novel" })).toBe(1);
  });

  it("ignores a subtitle that only the stored book has", () => {
    expect(matchedId([book(1, { title: "Saltmarch: A Novel" })], {})).toBe(1);
  });

  it("reports a match without the subtitle as inexact", () => {
    const find = createBookMatcher([book(1, { title: "Saltmarch" })]);
    expect(find({ title: "Saltmarch: A Novel", author: "Ada Marsh", isbn: null })).toMatchObject({ isExact: false });
  });

  it("prefers the full title over one without the subtitle", () => {
    const books = [book(1, { title: "Saltmarch" }), book(2, { title: "Saltmarch: The Return" })];
    expect(matchedId(books, { title: "Saltmarch: The Return" })).toBe(2);
  });

  it("doesn't match two different subtitles", () => {
    expect(matchedId([book(1, { title: "Saltmarch: Dawn" })], { title: "Saltmarch: Dusk" })).toBeNull();
  });

  it("doesn't choose between books that differ only in their subtitle", () => {
    const books = [book(1, { title: "Saltmarch: Dawn" }), book(2, { title: "Saltmarch: Dusk" })];
    expect(matchedId(books, {})).toBe("ambiguous");
  });

  it("finds the volume whose number is written differently", () => {
    const books = ["I", "II", "III"].map((n, i) => book(i + 1, { title: `Saltmarch: Volume ${n}` }));
    expect(matchedId(books, { title: "Saltmarch: Volume 2" })).toBe(2);
  });

  it("takes a title without a volume for the first one", () => {
    expect(matchedId([book(1, { title: "Saltmarch" })], { title: "Saltmarch, Book 1" })).toBe(1);
  });

  it("doesn't take a title without a volume for a later one", () => {
    expect(matchedId([book(1, { title: "Saltmarch" })], { title: "Saltmarch: Volume 2" })).toBeNull();
  });
});
