import { describe, expect, it } from "vitest";

import { Prisma } from "@/generated/prisma/client";
import { exportBooksToCSV, exportReadingGoalsToCSV, exportReadingProgressToCSV, exportToJSON } from "@/lib/export";
import { parseCSVFile } from "@/lib/import";
import { createFakeBook, createFakeReadingGoal, createFakeReadingProgress } from "@/lib/test-utils";
import type { BookForExport, ReadingProgressForExport } from "@/lib/types";

import { bookCSVSchema, goalCSVSchema, importJSONSchema, progressCSVSchema } from "./import";

// A DNF book with every optional field filled, written the way the app exports it.
function exportedBook(overrides: Partial<BookForExport> = {}): BookForExport {
  const {
    series: _series,
    seriesId: _seriesId,
    genres: _genres,
    ...book
  } = createFakeBook({
    id: 7,
    userId: "cluser000000000000000001",
    title: "Gideon the Ninth, Part One",
    titleSort: "Gideon the Ninth, Part One",
    author: "Tamsyn Muir",
    authorSort: "Muir, Tamsyn",
    isbn: "9781250313195",
    publishedYear: 2019,
    pageCount: 448,
    progress: 11.6,
    status: "DNF",
    privacyMode: "PRIVATE",
    rating: 3,
    goodreadsRating: new Prisma.Decimal("4.12"),
    goodreadsUrl: "https://www.goodreads.com/book/show/42036538",
    googleBooksUrl: "https://books.google.com/books?id=abc",
    review: 'Bones, "swords", and\na lot of attitude',
    coverUrl: "https://covers.example.com/gideon.jpg",
    seriesIndex: 1.5,
    summary: "Necromancers in space.",
    calibreId: 317,
    startedAt: new Date("2025-01-02T10:00:00.000Z"),
    finishedAt: null,
    resetAt: new Date("2024-12-01T09:00:00.000Z"),
    createdAt: new Date("2024-11-01T08:00:00.000Z"),
    updatedAt: new Date("2025-02-03T11:00:00.000Z"),
  });
  return { ...book, series: "The Locked Tomb", genres: ["Fantasy", "Horror"], ...overrides };
}

// A fractional progress entry, as the Calibre sync writes them.
function exportedProgress(): ReadingProgressForExport {
  return {
    ...createFakeReadingProgress({
      id: "clprog00000000000000001",
      userId: "cluser000000000000000001",
      bookId: 7,
      progress: 11.6,
      comments: "Skeletons, again",
      createdAt: new Date("2025-01-05T20:00:00.000Z"),
      updatedAt: new Date("2025-01-05T20:00:00.000Z"),
    }),
    book: { id: 7, title: "Gideon the Ninth, Part One", author: "Tamsyn Muir" },
  };
}

const exportedGoal = createFakeReadingGoal({
  id: "clgoal00000000000000001",
  userId: "cluser000000000000000001",
  year: 2025,
  goal: 24,
});

describe("CSV round trip", () => {
  it("preserves every exported book field", () => {
    const [parsed] = bookCSVSchema.array().parse(parseCSVFile(exportBooksToCSV([exportedBook()])));

    expect(parsed).toEqual({
      id: "7",
      title: "Gideon the Ninth, Part One",
      author: "Tamsyn Muir",
      review: 'Bones, "swords", and\na lot of attitude',
      summary: "Necromancers in space.",
      pageCount: 448,
      progress: 11.6,
      status: "DNF",
      rating: 3,
      goodreadsRating: 4.12,
      seriesIndex: 1.5,
      publishedYear: 2019,
      goodreadsUrl: "https://www.goodreads.com/book/show/42036538",
      googleBooksUrl: "https://books.google.com/books?id=abc",
      coverUrl: "https://covers.example.com/gideon.jpg",
      series: "The Locked Tomb",
      isbn: "9781250313195",
      calibreId: 317,
      startedAt: new Date("2025-01-02T10:00:00.000Z"),
      finishedAt: null,
      resetAt: new Date("2024-12-01T09:00:00.000Z"),
      createdAt: new Date("2024-11-01T08:00:00.000Z"),
      updatedAt: new Date("2025-02-03T11:00:00.000Z"),
    });
  });

  it("imports a book's missing URLs as null", () => {
    const book = exportedBook({ goodreadsUrl: null, googleBooksUrl: null, coverUrl: null });

    const [parsed] = bookCSVSchema.array().parse(parseCSVFile(exportBooksToCSV([book])));

    expect(parsed).toMatchObject({ goodreadsUrl: null, googleBooksUrl: null, coverUrl: null });
  });

  it("imports a book's missing page count as null", () => {
    const [parsed] = bookCSVSchema.array().parse(parseCSVFile(exportBooksToCSV([exportedBook({ pageCount: null })])));

    expect(parsed?.pageCount).toBeNull();
  });

  it("preserves a half-star rating", () => {
    const [parsed] = bookCSVSchema.array().parse(parseCSVFile(exportBooksToCSV([exportedBook({ rating: 4.5 })])));

    expect(parsed?.rating).toBe(4.5);
  });

  it("rejects a rating between half stars", () => {
    const result = bookCSVSchema.array().safeParse(parseCSVFile(exportBooksToCSV([exportedBook({ rating: 4.3 })])));

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[0, "rating"]]);
  });

  it("preserves every exported reading-progress field", () => {
    const [parsed] = progressCSVSchema.array().parse(parseCSVFile(exportReadingProgressToCSV([exportedProgress()])));

    expect(parsed).toEqual({
      id: "clprog00000000000000001",
      bookId: "7",
      bookTitle: "Gideon the Ninth, Part One",
      bookAuthor: "Tamsyn Muir",
      progress: 11.6,
      kind: "PROGRESS",
      comments: "Skeletons, again",
      createdAt: new Date("2025-01-05T20:00:00.000Z"),
    });
  });

  it("restores an Abandonment entry's kind", () => {
    const entry: ReadingProgressForExport = { ...exportedProgress(), kind: "ABANDONMENT" };

    const [parsed] = progressCSVSchema.array().parse(parseCSVFile(exportReadingProgressToCSV([entry])));

    expect(parsed?.kind).toBe("ABANDONMENT");
  });

  it("imports an older export's entries without a kind column as plain progress", () => {
    const olderExport = [
      "id,bookId,bookTitle,bookAuthor,progress,comments,createdAt",
      "clprog00000000000000001,7,Gideon,Tamsyn Muir,11.6,,2025-01-05T20:00:00.000Z",
    ].join("\n");

    const [parsed] = progressCSVSchema.array().parse(parseCSVFile(olderExport));

    expect(parsed?.kind).toBe("PROGRESS");
  });

  it("preserves every exported reading-goal field", () => {
    const [parsed] = goalCSVSchema.array().parse(parseCSVFile(exportReadingGoalsToCSV([exportedGoal])));

    expect(parsed).toEqual({ id: "clgoal00000000000000001", year: 2025, goal: 24 });
  });
});

describe("JSON round trip", () => {
  function exportJSON(book: BookForExport = exportedBook()): unknown {
    return JSON.parse(
      exportToJSON({
        user: null,
        books: [book],
        readingProgress: [],
        readingGoals: [],
        genres: [],
        exportDate: "2025-02-04T00:00:00.000Z",
      }),
    );
  }

  it("preserves a half-star rating", () => {
    expect(importJSONSchema.parse(exportJSON(exportedBook({ rating: 4.5 }))).books[0]?.rating).toBe(4.5);
  });

  it("rejects a rating between half stars", () => {
    const result = importJSONSchema.safeParse(exportJSON(exportedBook({ rating: 4.3 })));

    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["books", 0, "rating"]]);
  });

  function roundTrip(): ReturnType<typeof importJSONSchema.parse> {
    const json = exportToJSON({
      user: null,
      books: [exportedBook()],
      readingProgress: [exportedProgress()],
      readingGoals: [exportedGoal],
      genres: [
        { name: "Fantasy", isPrivate: false },
        { name: "Horror", isPrivate: true },
      ],
      exportDate: "2025-02-04T00:00:00.000Z",
    });
    return importJSONSchema.parse(JSON.parse(json));
  }

  it("preserves every exported book field", () => {
    expect(roundTrip().books[0]).toEqual({
      id: 7,
      userId: "cluser000000000000000001",
      title: "Gideon the Ninth, Part One",
      titleSort: "Gideon the Ninth, Part One",
      author: "Tamsyn Muir",
      authorSort: "Muir, Tamsyn",
      pageCount: 448,
      progress: 11.6,
      status: "DNF",
      privacyMode: "PRIVATE",
      genres: ["Fantasy", "Horror"],
      rating: 3,
      goodreadsRating: 4.12,
      goodreadsUrl: "https://www.goodreads.com/book/show/42036538",
      googleBooksUrl: "https://books.google.com/books?id=abc",
      review: 'Bones, "swords", and\na lot of attitude',
      coverUrl: "https://covers.example.com/gideon.jpg",
      isbn: "9781250313195",
      calibreId: 317,
      series: "The Locked Tomb",
      seriesIndex: 1.5,
      publishedYear: 2019,
      summary: "Necromancers in space.",
      startedAt: new Date("2025-01-02T10:00:00.000Z"),
      finishedAt: null,
      resetAt: new Date("2024-12-01T09:00:00.000Z"),
      createdAt: new Date("2024-11-01T08:00:00.000Z"),
      updatedAt: new Date("2025-02-03T11:00:00.000Z"),
    });
  });

  it("preserves every exported reading-progress field", () => {
    expect(roundTrip().readingProgress[0]).toEqual({
      id: "clprog00000000000000001",
      userId: "cluser000000000000000001",
      bookId: 7,
      progress: 11.6,
      kind: "PROGRESS",
      comments: "Skeletons, again",
      createdAt: new Date("2025-01-05T20:00:00.000Z"),
      updatedAt: new Date("2025-01-05T20:00:00.000Z"),
      book: { id: 7, title: "Gideon the Ninth, Part One", author: "Tamsyn Muir" },
    });
  });

  it("restores an Abandonment entry's kind", () => {
    const json = exportToJSON({
      user: null,
      books: [exportedBook()],
      readingProgress: [{ ...exportedProgress(), kind: "ABANDONMENT" }],
      readingGoals: [],
      genres: [],
      exportDate: "2025-02-04T00:00:00.000Z",
    });

    expect(importJSONSchema.parse(JSON.parse(json)).readingProgress[0]?.kind).toBe("ABANDONMENT");
  });

  it("preserves every exported reading-goal field", () => {
    expect(roundTrip().readingGoals[0]).toEqual({
      id: "clgoal00000000000000001",
      userId: "cluser000000000000000001",
      year: 2025,
      goal: 24,
    });
  });

  it("preserves the user's Genres with their private flags", () => {
    expect(roundTrip().genres).toEqual([
      { name: "Fantasy", isPrivate: false },
      { name: "Horror", isPrivate: true },
    ]);
  });
});
