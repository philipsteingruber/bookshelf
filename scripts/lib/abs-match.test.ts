import { describe, expect, it } from "vitest";

import { createAbsMatcher, type MatchableBook } from "./abs-match";

interface TestBook extends MatchableBook {
  id: number;
}

function book(id: number, overrides: Partial<TestBook> = {}): TestBook {
  return { id, title: `Tide ${id}`, author: "Ada Marsh", isbn: null, absItemId: null, ...overrides };
}

function matchedId(books: TestBook[], item: Partial<MatchableBook>): number | undefined {
  const find = createAbsMatcher(books);
  return find({ absItemId: "li_1", title: "Saltmarch", author: "Ada Marsh", isbn: null, ...item })?.id;
}

describe("createAbsMatcher", () => {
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

  it("ignores a subtitle that only one side has", () => {
    expect(matchedId([book(1, { title: "Saltmarch" })], { title: "Saltmarch: A Novel" })).toBe(1);
  });

  it("doesn't ignore the subtitle for a book linked to another item", () => {
    const books = [book(1, { title: "Saltmarch", absItemId: "li_other" })];
    expect(matchedId(books, { title: "Saltmarch: The Return" })).toBeUndefined();
  });

  it("finds the volume whose number is written differently", () => {
    const books = ["I", "II", "III"].map((n, i) => book(i + 1, { title: `Saltmarch: Volume ${n}` }));
    expect(matchedId(books, { title: "Saltmarch: Volume 1" })).toBe(1);
  });

  it("doesn't take one volume for another", () => {
    expect(matchedId([book(3, { title: "Saltmarch: Volume III" })], { title: "Saltmarch: Volume 1" })).toBeUndefined();
  });

  it("finds nothing when several books differ only in their subtitle", () => {
    const books = [book(1, { title: "Saltmarch: Dawn" }), book(2, { title: "Saltmarch: Dusk" })];
    expect(matchedId(books, { title: "Saltmarch: Noon" })).toBeUndefined();
  });
});
