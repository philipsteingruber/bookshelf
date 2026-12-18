import { describe, expect, it } from "vitest";

import { backfillBookAuthors, type BackfillBookAuthorsOptions, findAuthorLinkIssues } from "./author-link-check";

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

describe("backfillBookAuthors", () => {
  type Book = BackfillBookAuthorsOptions["books"][number];
  type Relink = BackfillBookAuthorsOptions["relinkBook"];

  const unlinked: Book = {
    id: 1,
    title: "Good Omens",
    author: "Terry Pratchett & Neil Gaiman",
    userId: "user-1",
    linkedAuthors: [],
  };
  const linked: Book = {
    id: 2,
    title: "Mort",
    author: "Terry Pratchett",
    userId: "user-1",
    linkedAuthors: [{ name: "Terry Pratchett", order: 0 }],
  };

  interface RunResult {
    logged: string;
    errors: string;
    relinked: Parameters<Relink>[0][];
  }

  async function run(apply: boolean, books: Book[] = [unlinked, linked], relink?: Relink): Promise<RunResult> {
    const lines: string[] = [];
    const errorLines: string[] = [];
    const relinked: Parameters<Relink>[0][] = [];
    await backfillBookAuthors({
      books,
      apply,
      log: (line) => lines.push(line),
      logError: (line) => errorLines.push(line),
      relinkBook: async (book) => {
        relinked.push(book);
        await relink?.(book);
      },
    });
    return { logged: lines.join("\n"), errors: errorLines.join("\n"), relinked };
  }

  it("lists each book whose links don't match its author string", async () => {
    const { logged } = await run(false);

    expect(logged).toContain("[1] Good Omens — missing");
  });

  it("leaves books with matching links out of the listing", async () => {
    const { logged } = await run(false);

    expect(logged).not.toContain("Mort");
  });

  it("reports the number of books to relink for the maintenance runner", async () => {
    const { logged } = await run(false);

    expect(logged).toContain("MAINTENANCE_RESULT: changes=1");
  });

  it("writes nothing in dry-run mode", async () => {
    const { relinked } = await run(false);

    expect(relinked).toEqual([]);
  });

  it("relinks each flagged book to the authors parsed from its author string when applied", async () => {
    const { relinked } = await run(true);

    expect(relinked).toEqual([{ bookId: 1, userId: "user-1", authors: ["Terry Pratchett", "Neil Gaiman"] }]);
  });

  it("keeps relinking the remaining books after one relink fails", async () => {
    const other: Book = { ...unlinked, id: 3, title: "The Long Earth", author: "Terry Pratchett & Stephen Baxter" };
    const failFirst: Relink = async ({ bookId }) => {
      if (bookId === 1) throw new Error("connection reset");
    };

    const { relinked } = await run(true, [unlinked, other], failFirst);

    expect(relinked.map((book) => book.bookId)).toEqual([1, 3]);
  });

  it("logs a failed relink as an error naming the book", async () => {
    const { errors } = await run(true, [unlinked], async () => {
      throw new Error("connection reset");
    });

    expect(errors).toContain('Failed to relink [1] "Good Omens": connection reset');
  });

  it("returns the number of books that failed to relink", async () => {
    const other: Book = { ...unlinked, id: 3, title: "The Long Earth", author: "Terry Pratchett & Stephen Baxter" };

    const failed = await backfillBookAuthors({
      books: [unlinked, other],
      apply: true,
      log: () => {},
      logError: () => {},
      relinkBook: async ({ bookId }) => {
        if (bookId === 1) throw new Error("connection reset");
      },
    });

    expect(failed).toBe(1);
  });

  it("returns zero failures in a dry run", async () => {
    const failed = await backfillBookAuthors({
      books: [unlinked],
      apply: false,
      log: () => {},
      logError: () => {},
      relinkBook: async () => {
        throw new Error("never called");
      },
    });

    expect(failed).toBe(0);
  });
});
