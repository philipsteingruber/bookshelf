import { describe, expect, it } from "vitest";

import type { PageCreditBook, PageCreditProgress } from "./page-credits";
import { creditLoggedPages, creditPagesRead } from "./page-credits";

const book: PageCreditBook = { id: 1, status: "DNF", pageCount: 100, finishedAt: null };

const entry = (
  createdAt: string,
  progress: number,
  kind: PageCreditProgress["kind"] = "PROGRESS",
): PageCreditProgress => ({ bookId: 1, progress, kind, createdAt: new Date(createdAt) });

describe("creditPagesRead", () => {
  it("credits nothing for an Abandonment entry above the last logged progress", () => {
    // The 50% entry the abandonment was recorded at has been deleted since
    const progress = [entry("2025-03-01T12:00:00Z", 30), entry("2025-03-05T12:00:00Z", 50, "ABANDONMENT")];

    const credits = creditPagesRead({ books: [book], progress });

    expect(credits.map((credit) => credit.pages)).toEqual([30]);
  });

  it("measures progress logged after an Abandonment entry against the last logged progress", () => {
    const progress = [
      entry("2025-03-01T12:00:00Z", 30),
      entry("2025-03-05T12:00:00Z", 50, "ABANDONMENT"),
      entry("2025-04-01T12:00:00Z", 40),
    ];

    const credits = creditPagesRead({ books: [book], progress });

    expect(credits.map((credit) => credit.pages)).toEqual([30, 10]);
  });

  it("credits nothing for a Restart entry", () => {
    const progress = [entry("2025-03-01T12:00:00Z", 60), entry("2025-04-01T12:00:00Z", 0, "RESTART")];

    const credits = creditPagesRead({ books: [book], progress });

    expect(credits.map((credit) => credit.pages)).toEqual([60]);
  });

  it("credits nothing for plain progress that drops below the previous entry", () => {
    const progress = [entry("2025-03-01T12:00:00Z", 50), entry("2025-03-02T12:00:00Z", 20)];

    const credits = creditPagesRead({ books: [book], progress });

    expect(credits.map((credit) => credit.pages)).toEqual([50]);
  });

  it("credits reading on from the lower point after a plain drop in progress", () => {
    const progress = [
      entry("2025-03-01T12:00:00Z", 50),
      entry("2025-03-02T12:00:00Z", 20),
      entry("2025-03-03T12:00:00Z", 30),
    ];

    const credits = creditPagesRead({ books: [book], progress });

    expect(credits.map((credit) => credit.pages)).toEqual([50, 10]);
  });

  it("credits pages read again after a Restart from zero", () => {
    const progress = [
      entry("2025-03-01T12:00:00Z", 60),
      entry("2025-04-01T12:00:00Z", 0, "RESTART"),
      entry("2025-04-02T12:00:00Z", 20),
    ];

    const credits = creditPagesRead({ books: [book], progress });

    expect(credits.map((credit) => credit.pages)).toEqual([60, 20]);
  });
});

describe("creditLoggedPages", () => {
  it("credits none of a finished book's unlogged pages", () => {
    const finishedBook: PageCreditBook = { ...book, status: "READ", finishedAt: new Date("2025-03-10T12:00:00Z") };

    const credits = creditLoggedPages({ books: [finishedBook], progress: [entry("2025-03-01T12:00:00Z", 60)] });

    expect(credits.map((credit) => credit.pages)).toEqual([60]);
  });
});
