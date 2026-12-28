import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type z from "zod";

import { syncBookGenres } from "@/lib/book";
import type { SteamLevel } from "@/lib/book/steam-level";
import type { bookFiltersSchema } from "@/lib/schemas/book-filters";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { createDatabaseCaller, seedBook } from "@/lib/test-utils";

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

  describe("Steam Level", () => {
    type LibraryQuery = NonNullable<z.input<typeof bookFiltersSchema>>;

    /** Titles the library lists for a query, over books seeded in this order. */
    async function listedTitles(
      seeds: { title: string; steamLevel: SteamLevel | null; genre?: string }[],
      query: LibraryQuery,
    ): Promise<string[]> {
      const { caller, user } = await createDatabaseCaller(bookRouter, db.prisma);
      for (const { title, steamLevel, genre } of seeds) {
        const book = await seedBook(db.prisma, user.id, { title, titleSort: title.toLowerCase(), steamLevel });
        if (genre) await syncBookGenres(db.prisma, [genre], book.id, user.id);
      }
      const { books } = await caller.getBooks(query);
      return books.map((b) => b.title);
    }

    it("lists only books with one of the chosen levels", async () => {
      const seeds = [
        { title: "A", steamLevel: 1 as const },
        { title: "B", steamLevel: 3 as const },
        { title: "C", steamLevel: 5 as const },
        { title: "D", steamLevel: null },
      ];

      expect(await listedTitles(seeds, { steamLevels: [1, 5] })).toEqual(["A", "C"]);
    });

    it("lists only books that match both the chosen levels and the chosen Genres", async () => {
      const seeds = [
        { title: "A", steamLevel: 4 as const, genre: "Fantasy" },
        { title: "B", steamLevel: 4 as const, genre: "Romance" },
        { title: "C", steamLevel: 2 as const, genre: "Romance" },
      ];

      expect(await listedTitles(seeds, { steamLevels: [4], genres: ["Romance"] })).toEqual(["B"]);
    });

    const unsorted = [
      { title: "None", steamLevel: null },
      { title: "Mild", steamLevel: 1 as const },
      { title: "Hot", steamLevel: 5 as const },
    ];

    it("lists books without a level last when sorting from the lowest level", async () => {
      const titles = await listedTitles(unsorted, { sortBy: "steamLevel", sortDirection: "asc" });

      expect(titles).toEqual(["Mild", "Hot", "None"]);
    });

    it("lists books without a level last when sorting from the highest level", async () => {
      const titles = await listedTitles(unsorted, { sortBy: "steamLevel", sortDirection: "desc" });

      expect(titles).toEqual(["Hot", "Mild", "None"]);
    });

    it("lists books with the same level by title", async () => {
      const seeds = [
        { title: "Zephyr", steamLevel: 3 as const },
        { title: "Anchor", steamLevel: 3 as const },
      ];

      expect(await listedTitles(seeds, { sortBy: "steamLevel", sortDirection: "desc" })).toEqual(["Anchor", "Zephyr"]);
    });
  });
});
