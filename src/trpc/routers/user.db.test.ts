import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type z from "zod";

import type { bookCSVSchema, importJSONSchema, progressCSVSchema } from "@/lib/schemas";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { createDatabaseCaller, seedBook } from "@/lib/test-utils";

import { userRouter } from "./user";

type ImportFile = z.input<typeof importJSONSchema>;
type CSVImportFile = {
  books: z.input<typeof bookCSVSchema>[];
  progress: z.input<typeof progressCSVSchema>[];
};
type ImportBook = ImportFile["books"][number];

describe("userRouter.importData against a real database", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase();
  });
  beforeEach(async () => {
    await db.reset();
  });
  afterAll(async () => {
    await db.close();
  });

  const exportedAt = "2025-09-12T19:00:00.000Z";
  const userId = "cluser000000001";

  const exportedBook = (id: number, overrides: Partial<ImportBook> = {}): ImportBook => ({
    id,
    title: `Tide ${id}`,
    titleSort: `Tide ${id}`,
    author: "Ada Marsh",
    authorSort: "Marsh, Ada",
    pageCount: 300,
    progress: 40,
    rating: null,
    goodreadsRating: null,
    goodreadsUrl: null,
    googleBooksUrl: null,
    review: null,
    coverUrl: null,
    isbn: `978000000000${id}`,
    series: null,
    seriesIndex: null,
    publishedYear: 2020,
    summary: null,
    status: "READING",
    privacyMode: "AUTOMATIC",
    genres: [],
    userId,
    startedAt: exportedAt,
    finishedAt: null,
    createdAt: exportedAt,
    updatedAt: exportedAt,
    ...overrides,
  });

  const exportedProgress = (bookId: number): ImportFile["readingProgress"][number] => ({
    id: `clprogress0000${bookId}`,
    userId,
    bookId,
    progress: 40,
    kind: "PROGRESS",
    comments: null,
    createdAt: exportedAt,
    updatedAt: exportedAt,
    book: { id: bookId, title: `Tide ${bookId}`, author: "Ada Marsh" },
  });

  const importFile = (overrides: Partial<ImportFile> = {}): ImportFile => ({
    user: null,
    books: [exportedBook(1)],
    readingProgress: [exportedProgress(1)],
    readingGoals: [{ id: "clgoal0000000001", year: 2025, goal: 20, userId }],
    genres: [{ name: "Fantasy", isPrivate: false }],
    exportDate: exportedAt,
    ...overrides,
  });

  async function rowCounts(): Promise<{ books: number; progress: number; genres: number; goals: number }> {
    // One query at a time: the in-process database serves a single connection.
    const books = await db.prisma.book.count();
    const progress = await db.prisma.readingProgress.count();
    const genres = await db.prisma.genre.count();
    const goals = await db.prisma.readingGoal.count();
    return { books, progress, genres, goals };
  }

  const nothingSaved = { books: 0, progress: 0, genres: 0, goals: 0 };

  describe("when the file fails validation", () => {
    it("rejects the file before writing anything when a later book is invalid", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);
      const file = importFile({ books: [exportedBook(1), exportedBook(2, { title: "" })] });

      await expect(caller.importData({ format: "json", data: { json: file } })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });

      expect(await rowCounts()).toEqual(nothingSaved);
    });
  });

  describe("when a write fails partway", () => {
    it("rolls back every earlier write when the last goal is one the database rejects", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);
      // A year beyond the column's integer range passes validation and only fails once the goal is written, after
      // the genres, books and progress entries before it have already landed inside the transaction.
      const file = importFile({ readingGoals: [{ id: "clgoal0000000001", year: 5_000_000_000, goal: 20, userId }] });

      await expect(caller.importData({ format: "json", data: { json: file } })).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        message: "Couldn't import goal for 5000000000. Nothing was imported.",
      });

      expect(await rowCounts()).toEqual(nothingSaved);
    });
  });

  describe("when a later row hits a unique constraint", () => {
    // The importer's duplicate check looks a series up by its raw name, but saving trims it. Two books at the same
    // index of "Saga" and " Saga" pass the check and clash on the unique (seriesId, seriesIndex) index.
    const clashingBooks = (): ImportBook[] => [
      exportedBook(1, { series: "Saga", seriesIndex: 1 }),
      exportedBook(2, { series: " Saga", seriesIndex: 1 }),
    ];

    it("rejects the import with BAD_REQUEST naming the conflicting book", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);

      await expect(
        caller.importData({ format: "json", data: { json: importFile({ books: clashingBooks() }) } }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: `Couldn't import book "Tide 2": it conflicts with something already in your library. Nothing was imported.`,
      });
    });

    it("leaves no trace of the rows saved before the conflict", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);

      await caller
        .importData({ format: "json", data: { json: importFile({ books: clashingBooks() }) } })
        .catch(() => undefined);

      expect(await rowCounts()).toEqual(nothingSaved);
    });

    it("keeps the books the user already had", async () => {
      const { caller, user } = await createDatabaseCaller(userRouter, db.prisma);
      await seedBook(db.prisma, user.id, {
        title: "Old Tide",
        titleSort: "Old Tide",
        author: "Zed Quill",
        authorSort: "Quill, Zed",
      });

      await caller
        .importData({ format: "json", data: { json: importFile({ books: clashingBooks() }) } })
        .catch(() => undefined);

      expect((await rowCounts()).books).toBe(1);
    });
  });

  describe("when the same file is imported twice", () => {
    it("reports each already-imported book as skipped", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);
      const file = importFile({ books: [exportedBook(1), exportedBook(2)], readingProgress: [] });
      await caller.importData({ format: "json", data: { json: file } });

      const second = await caller.importData({ format: "json", data: { json: file } });

      expect(second.skipped.books).toBe(2);
      expect(second.created.books).toBe(0);
    });

    it("adds no second copy of a book", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);
      const file = importFile({ books: [exportedBook(1), exportedBook(2)], readingProgress: [] });
      await caller.importData({ format: "json", data: { json: file } });

      await caller.importData({ format: "json", data: { json: file } });

      expect((await rowCounts()).books).toBe(2);
    });

    it("adds no second copy of a book's progress entries", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);
      const file = importFile();
      await caller.importData({ format: "json", data: { json: file } });
      const before = await db.prisma.readingProgress.count();

      await caller.importData({ format: "json", data: { json: file } });

      expect(await db.prisma.readingProgress.count()).toBe(before);
    });

    it("reports the progress entries of a skipped book as skipped", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);
      const file = importFile();
      await caller.importData({ format: "json", data: { json: file } });

      const second = await caller.importData({ format: "json", data: { json: file } });

      expect(second.created.progress).toBe(0);
      expect(second.skipped.progress).toBe(1);
    });

    const csvExport = (): CSVImportFile => ({
      books: [
        {
          id: "1",
          title: "Tide 1",
          author: "Ada Marsh",
          review: "",
          summary: "",
          pageCount: "300",
          progress: "40",
          status: "READING" as const,
          rating: "",
          goodreadsRating: "",
          seriesIndex: "",
          publishedYear: "",
          goodreadsUrl: null,
          googleBooksUrl: null,
          coverUrl: null,
          series: "",
          isbn: "9780000000001",
          calibreId: "",
          startedAt: exportedAt,
          finishedAt: "",
          dnfAt: "",
          resetAt: "",
          createdAt: exportedAt,
          updatedAt: exportedAt,
        },
      ],
      progress: [
        {
          id: "clprogress00001",
          bookId: "1",
          bookTitle: "Tide 1",
          bookAuthor: "Ada Marsh",
          progress: "40",
          comments: "",
          createdAt: exportedAt,
        },
      ],
    });

    it("adds no second copy of a book's progress entries when the CSV import repeats", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);
      await caller.importData({ format: "csv", data: csvExport() });
      const before = await db.prisma.readingProgress.count();

      await caller.importData({ format: "csv", data: csvExport() });

      expect(await db.prisma.readingProgress.count()).toBe(before);
    });

    it("reports a skipped book's CSV progress entries as skipped when the import repeats", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);
      await caller.importData({ format: "csv", data: csvExport() });

      const second = await caller.importData({ format: "csv", data: csvExport() });

      expect(second.skipped.progress).toBe(1);
    });

    it("imports a new book from a file that also holds an existing one", async () => {
      const { caller } = await createDatabaseCaller(userRouter, db.prisma);
      await caller.importData({
        format: "json",
        data: { json: importFile({ books: [exportedBook(1)], readingProgress: [] }) },
      });

      const result = await caller.importData({
        format: "json",
        data: { json: importFile({ books: [exportedBook(1), exportedBook(2)], readingProgress: [] }) },
      });

      expect(result.created.books).toBe(1);
      expect(result.skipped.books).toBe(1);
    });
  });
});
