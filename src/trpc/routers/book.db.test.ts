import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { createDatabaseCaller } from "@/lib/test-utils";

import { bookRouter } from "./book";

describe("bookRouter against a real database", () => {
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

  type BookInput = { title: string; author: string; publishedYear: number; series?: string; seriesIndex?: number };
  const bookInput = (overrides: Partial<BookInput> = {}): BookInput => ({
    title: "Tide One",
    author: "Ada Marsh",
    publishedYear: 2020,
    ...overrides,
  });

  async function linkedAuthorNames(bookId: number): Promise<string[]> {
    const links = await db.prisma.bookAuthor.findMany({
      where: { bookId },
      orderBy: { order: "asc" },
      include: { author: true },
    });
    return links.map((link) => link.author.name);
  }

  describe("author order", () => {
    it("keeps the order the authors were given when a book is created", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);

      const { book } = await caller.createBook(bookInput({ author: "Zed Quill & Ada Marsh & Mo Vale" }));

      expect(await linkedAuthorNames(book.id)).toEqual(["Zed Quill", "Ada Marsh", "Mo Vale"]);
    });

    it("keeps the new order when a book's authors are reordered", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(bookInput({ author: "Ada Marsh & Zed Quill" }));

      await caller.updateBook({ bookId: book.id, data: { author: "Zed Quill & Ada Marsh" } });

      expect(await linkedAuthorNames(book.id)).toEqual(["Zed Quill", "Ada Marsh"]);
    });
  });

  describe("author cleanup", () => {
    it("keeps an author dropped from one book while another book still credits them", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book: first } = await caller.createBook(bookInput({ author: "Ada Marsh & Zed Quill" }));
      await caller.createBook(bookInput({ title: "Tide Two", author: "Zed Quill" }));

      await caller.updateBook({ bookId: first.id, data: { author: "Ada Marsh" } });

      const names = (await db.prisma.author.findMany()).map((a) => a.name).sort();
      expect(names).toEqual(["Ada Marsh", "Zed Quill"]);
    });

    it("deletes an author dropped from their last book", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(bookInput({ author: "Ada Marsh & Zed Quill" }));

      await caller.updateBook({ bookId: book.id, data: { author: "Ada Marsh" } });

      const names = (await db.prisma.author.findMany()).map((a) => a.name);
      expect(names).toEqual(["Ada Marsh"]);
    });

    it("keeps an author of a deleted book while another book still credits them", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(bookInput());
      await caller.createBook(bookInput({ title: "Tide Two" }));

      await caller.deleteBook(book.id);

      expect(await db.prisma.author.count()).toBe(1);
    });

    it("deletes an author when their last book is deleted", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(bookInput());

      await caller.deleteBook(book.id);

      expect(await db.prisma.author.count()).toBe(0);
    });
  });

  describe("duplicate author names", () => {
    it("links an author once when the name appears twice in a book's author list", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);

      const { book } = await caller.createBook(bookInput({ author: "Ada Marsh & Ada Marsh" }));

      expect(await linkedAuthorNames(book.id)).toEqual(["Ada Marsh"]);
    });

    it("links an author once when an update repeats the name", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(bookInput());

      await caller.updateBook({ bookId: book.id, data: { author: "Ada Marsh & Ada Marsh" } });

      expect(await linkedAuthorNames(book.id)).toEqual(["Ada Marsh"]);
    });
  });

  describe("series names", () => {
    it("resolves a series name with surrounding whitespace to the existing series", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      await caller.createBook(bookInput({ series: "Saltmarch", seriesIndex: 1 }));

      await caller.createBook(bookInput({ title: "Tide Two", series: "  Saltmarch  ", seriesIndex: 2 }));

      const series = await db.prisma.series.findMany();
      expect(series.map((s) => s.name)).toEqual(["Saltmarch"]);
    });
  });

  describe("series cleanup", () => {
    it("keeps a series while another book remains in it after a book is deleted", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(bookInput({ series: "Saltmarch", seriesIndex: 1 }));
      await caller.createBook(bookInput({ title: "Tide Two", series: "Saltmarch", seriesIndex: 2 }));

      await caller.deleteBook(book.id);

      expect(await db.prisma.series.count()).toBe(1);
    });

    it("deletes a series when its last book is deleted", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(bookInput({ series: "Saltmarch", seriesIndex: 1 }));

      await caller.deleteBook(book.id);

      expect(await db.prisma.series.count()).toBe(0);
    });

    it("keeps a series while another book remains in it after a book moves out", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(bookInput({ series: "Saltmarch", seriesIndex: 1 }));
      await caller.createBook(bookInput({ title: "Tide Two", series: "Saltmarch", seriesIndex: 2 }));

      await caller.updateBook({ bookId: book.id, data: { series: "" } });

      expect(await db.prisma.series.count()).toBe(1);
    });

    it("deletes a series when its last book moves out of it", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(bookInput({ series: "Saltmarch", seriesIndex: 1 }));

      await caller.updateBook({ bookId: book.id, data: { series: "" } });

      expect(await db.prisma.series.count()).toBe(0);
    });
  });

  describe("per-user rows", () => {
    it("gives two users who share a series name separate series", async () => {
      const { caller: first } = await createDatabaseCaller(bookRouter, db.prisma, { clerkId: "clerk-a" });
      const { caller: second } = await createDatabaseCaller(bookRouter, db.prisma, { clerkId: "clerk-b" });

      await first.createBook(bookInput({ series: "Saltmarch", seriesIndex: 1 }));
      await second.createBook(bookInput({ series: "Saltmarch", seriesIndex: 1 }));

      expect(await db.prisma.series.count({ where: { name: "Saltmarch" } })).toBe(2);
    });

    it("gives two users who share an author name separate authors", async () => {
      const { caller: first } = await createDatabaseCaller(bookRouter, db.prisma, { clerkId: "clerk-a" });
      const { caller: second } = await createDatabaseCaller(bookRouter, db.prisma, { clerkId: "clerk-b" });

      await first.createBook(bookInput());
      await second.createBook(bookInput());

      expect(await db.prisma.author.count({ where: { name: "Ada Marsh" } })).toBe(2);
    });

    it("keeps another user's author when this user deletes their only book by that name", async () => {
      const { caller: first } = await createDatabaseCaller(bookRouter, db.prisma, { clerkId: "clerk-a" });
      const { caller: second } = await createDatabaseCaller(bookRouter, db.prisma, { clerkId: "clerk-b" });
      const { book } = await first.createBook(bookInput());
      await second.createBook(bookInput());

      await first.deleteBook(book.id);

      expect(await db.prisma.author.count({ where: { name: "Ada Marsh" } })).toBe(1);
    });
  });

  describe("half-star ratings", () => {
    const readBookInput = (rating: number): BookInput & { alreadyRead: boolean; finishedAt: Date; rating: number } => ({
      ...bookInput(),
      alreadyRead: true,
      finishedAt: new Date("2026-03-01T12:00:00Z"),
      rating,
    });

    it("stores a half-star rating set on a book", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(bookInput());

      await caller.updateRating({ bookId: book.id, rating: 4.5 });

      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { rating: true } });
      expect(row.rating).toBe(4.5);
    });

    it("stores a half-star rating given when a book is created", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);

      const { book } = await caller.createBook(readBookInput(2.5));

      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { rating: true } });
      expect(row.rating).toBe(2.5);
    });

    it("lists a half-star book under the whole-star minimum below it", async () => {
      const { caller } = await createDatabaseCaller(bookRouter, db.prisma);
      const { book } = await caller.createBook(readBookInput(4.5));

      const { books } = await caller.getBooks({ rating: 4 });

      expect(books.map((b) => b.id)).toEqual([book.id]);
    });
  });
});
