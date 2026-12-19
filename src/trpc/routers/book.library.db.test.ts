import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Book, User } from "@/generated/prisma/client";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { createDatabaseCaller } from "@/lib/test-utils";

import { bookRouter } from "./book";

describe("bookRouter library listing against a real database", () => {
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

  type SeedBook = {
    title: string;
    author?: string;
    isbn?: string;
    series?: string;
    genres?: string[];
    rating?: number;
  };

  type Caller = ReturnType<typeof bookRouter.createCaller>;

  async function seedLibraryBook(userId: string, book: SeedBook): Promise<Book> {
    return db.prisma.book.create({
      data: {
        title: book.title,
        titleSort: book.title.toLowerCase(),
        author: book.author ?? "Nobody Known",
        authorSort: (book.author ?? "Nobody Known").toLowerCase(),
        isbn: book.isbn,
        rating: book.rating,
        user: { connect: { id: userId } },
        ...(book.series && {
          series: {
            connectOrCreate: {
              where: { name_userId: { name: book.series, userId } },
              create: { name: book.series, nameSort: book.series.toLowerCase(), userId },
            },
          },
        }),
        ...(book.genres && {
          genres: {
            connectOrCreate: book.genres.map((name) => ({
              where: { userId_name: { userId, name } },
              create: { name, userId },
            })),
          },
        }),
      },
    });
  }

  async function searchTitles(search: string, caller: Caller): Promise<string[]> {
    const { books } = await caller.getBooks({ search });
    return books.map((book) => book.title);
  }

  async function setup(): Promise<{ caller: Caller; user: User }> {
    return createDatabaseCaller(bookRouter, db.prisma);
  }

  describe("search", () => {
    it("matches a book by title, ignoring case", async () => {
      const { caller, user } = await setup();
      await seedLibraryBook(user.id, { title: "The Lantern Road" });
      await seedLibraryBook(user.id, { title: "Other Book" });

      expect(await searchTitles("LANTERN", caller)).toEqual(["The Lantern Road"]);
    });

    it("matches a book by author, ignoring case", async () => {
      const { caller, user } = await setup();
      await seedLibraryBook(user.id, { title: "First", author: "Ada Marsh" });
      await seedLibraryBook(user.id, { title: "Second", author: "Zed Quill" });

      expect(await searchTitles("marsh", caller)).toEqual(["First"]);
    });

    it("matches a book by its series name, ignoring case", async () => {
      const { caller, user } = await setup();
      await seedLibraryBook(user.id, { title: "First", series: "The Tide Cycle" });
      await seedLibraryBook(user.id, { title: "Second", series: "Other Saga" });

      expect(await searchTitles("TIDE cycle", caller)).toEqual(["First"]);
    });

    it("matches a book by ISBN", async () => {
      const { caller, user } = await setup();
      await seedLibraryBook(user.id, { title: "First", isbn: "9781234567897" });
      await seedLibraryBook(user.id, { title: "Second", isbn: "9780000000002" });

      expect(await searchTitles("567897", caller)).toEqual(["First"]);
    });

    it("matches a book by genre name, ignoring case", async () => {
      const { caller, user } = await setup();
      await seedLibraryBook(user.id, { title: "First", genres: ["Horror", "Thriller"] });
      await seedLibraryBook(user.id, { title: "Second", genres: ["Romance"] });

      expect(await searchTitles("hORROR", caller)).toEqual(["First"]);
    });

    it("lists a book once when several of its genres match", async () => {
      const { caller, user } = await setup();
      await seedLibraryBook(user.id, { title: "First", genres: ["Space Opera", "Space Western"] });

      const { books, totalCount } = await caller.getBooks({ search: "space" });

      expect(books.map((book) => book.title)).toEqual(["First"]);
      expect(totalCount).toBe(1);
    });

    it("leaves out another user's matching books", async () => {
      const { caller, user } = await setup();
      const { user: other } = await createDatabaseCaller(bookRouter, db.prisma, { clerkId: "clerk_other" });
      await seedLibraryBook(user.id, { title: "Mine Lantern" });
      await seedLibraryBook(other.id, { title: "Theirs Lantern" });

      expect(await searchTitles("lantern", caller)).toEqual(["Mine Lantern"]);
    });
  });

  describe("paging", () => {
    async function seedTiedBooks(userId: string, count: number): Promise<void> {
      for (let index = 1; index <= count; index++) {
        await seedLibraryBook(userId, { title: `Tied ${index}`, rating: 4 });
      }
    }

    it("returns every book exactly once when paging through books tied on the sort field", async () => {
      const { caller, user } = await setup();
      await seedTiedBooks(user.id, 7);

      const seen: string[] = [];
      for (const page of [1, 2, 3, 4]) {
        const { books } = await caller.getBooks({ sortBy: "rating", sortDirection: "desc", limit: 2, page });
        seen.push(...books.map((book) => book.title));
      }

      expect(seen.toSorted()).toEqual(Array.from({ length: 7 }, (_, index) => `Tied ${index + 1}`));
    });

    it("returns every matching book exactly once when paging through a search with tied sort values", async () => {
      const { caller, user } = await setup();
      await seedTiedBooks(user.id, 5);
      await seedLibraryBook(user.id, { title: "Unrelated", rating: 4 });

      const seen: string[] = [];
      for (const page of [1, 2, 3]) {
        const { books } = await caller.getBooks({
          search: "tied",
          sortBy: "rating",
          sortDirection: "desc",
          limit: 2,
          page,
        });
        seen.push(...books.map((book) => book.title));
      }

      expect(seen.toSorted()).toEqual(["Tied 1", "Tied 2", "Tied 3", "Tied 4", "Tied 5"]);
    });

    it("reports only the matching books in the total when a search term is given", async () => {
      const { caller, user } = await setup();
      await seedTiedBooks(user.id, 5);
      await seedLibraryBook(user.id, { title: "Unrelated", rating: 4 });

      const { books, totalCount } = await caller.getBooks({ search: "tied", limit: 2, page: 1 });

      expect(books).toHaveLength(2);
      expect(totalCount).toBe(5);
    });

    it("reports the total across all pages", async () => {
      const { caller, user } = await setup();
      await seedTiedBooks(user.id, 5);

      const { books, totalCount } = await caller.getBooks({ limit: 2, page: 3 });

      expect(books).toHaveLength(1);
      expect(totalCount).toBe(5);
    });
  });
});
