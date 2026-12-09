import { describe, expect, it } from "vitest";

import { findAuthorLinkIssues } from "./author-link-check";

describe("findAuthorLinkIssues", () => {
  it("reports a book with no BookAuthor links as missing", () => {
    const issues = findAuthorLinkIssues([
      { id: 1, title: "Good Omens", author: "Terry Pratchett & Neil Gaiman", linkedAuthors: [] },
    ]);

    expect(issues).toEqual([
      {
        bookId: 1,
        title: "Good Omens",
        author: "Terry Pratchett & Neil Gaiman",
        kind: "missing",
        expected: ["Terry Pratchett", "Neil Gaiman"],
        linked: [],
      },
    ]);
  });

  it("skips a book whose links name the same authors in the same credited order", () => {
    const issues = findAuthorLinkIssues([
      {
        id: 1,
        title: "Good Omens",
        author: "Terry Pratchett & Neil Gaiman",
        linkedAuthors: [
          { name: "Terry Pratchett", order: 0 },
          { name: "Neil Gaiman", order: 1 },
        ],
      },
    ]);

    expect(issues).toEqual([]);
  });

  it("compares links by their order column rather than the sequence they are listed in", () => {
    const issues = findAuthorLinkIssues([
      {
        id: 1,
        title: "Good Omens",
        author: "Terry Pratchett & Neil Gaiman",
        linkedAuthors: [
          { name: "Neil Gaiman", order: 1 },
          { name: "Terry Pratchett", order: 0 },
        ],
      },
    ]);

    expect(issues).toEqual([]);
  });

  it("reports a book whose links credit its authors in a different order as a mismatch", () => {
    const issues = findAuthorLinkIssues([
      {
        id: 1,
        title: "Good Omens",
        author: "Terry Pratchett & Neil Gaiman",
        linkedAuthors: [
          { name: "Neil Gaiman", order: 0 },
          { name: "Terry Pratchett", order: 1 },
        ],
      },
    ]);

    expect(issues.map((issue) => issue.kind)).toEqual(["mismatch"]);
  });

  it("reports a book linked to only some of its credited authors as a mismatch", () => {
    const issues = findAuthorLinkIssues([
      {
        id: 1,
        title: "Good Omens",
        author: "Terry Pratchett & Neil Gaiman",
        linkedAuthors: [{ name: "Terry Pratchett & Neil Gaiman", order: 0 }],
      },
    ]);

    expect(issues).toEqual([
      {
        bookId: 1,
        title: "Good Omens",
        author: "Terry Pratchett & Neil Gaiman",
        kind: "mismatch",
        expected: ["Terry Pratchett", "Neil Gaiman"],
        linked: ["Terry Pratchett & Neil Gaiman"],
      },
    ]);
  });
});
