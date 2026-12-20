import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Book, Prisma } from "@/generated/prisma/client";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { seedUser } from "@/lib/test-utils";

import { createBookWithAuthors, updateBookWithAuthors } from "./book-write";

describe("book write", () => {
  let db: TestDatabase;
  let userId: string;
  beforeAll(async () => {
    db = await createTestDatabase();
  });
  beforeEach(async () => {
    await db.reset();
    userId = (await seedUser(db.prisma)).id;
  });
  afterAll(async () => {
    await db.close();
  });

  const newBookData = (): Prisma.BookUncheckedCreateInput => ({
    title: "Tide One",
    titleSort: "tide one",
    author: "Ada Marsh",
    authorSort: "Marsh, Ada",
    publishedYear: 2020,
    userId,
  });

  describe("createBookWithAuthors", () => {
    it("links the credited authors to the new book", async () => {
      const book = await createBookWithAuthors(db.prisma, newBookData(), ["Ada Marsh", "Zed Quill"], userId);

      const links = await db.prisma.bookAuthor.findMany({
        where: { bookId: book.id },
        orderBy: { order: "asc" },
        include: { author: true },
      });
      expect(links.map((l) => l.author.name)).toEqual(["Ada Marsh", "Zed Quill"]);
    });

    it("leaves no book row behind when linking the authors fails", async () => {
      await expect(
        createBookWithAuthors(db.prisma, newBookData(), ["Ada Marsh", "Ada Marsh"], userId),
      ).rejects.toThrow();

      expect(await db.prisma.book.count()).toBe(0);
    });
  });

  describe("updateBookWithAuthors", () => {
    async function seedBook(): Promise<Book> {
      return createBookWithAuthors(db.prisma, newBookData(), ["Ada Marsh"], userId);
    }

    it("replaces the linked authors with the new ones", async () => {
      const book = await seedBook();

      await updateBookWithAuthors(
        db.prisma,
        book.id,
        { author: "Zed Quill", authorSort: "Quill, Zed" },
        { authorNames: ["Zed Quill"], userId, orphanedSeriesId: null },
      );

      const links = await db.prisma.bookAuthor.findMany({ where: { bookId: book.id }, include: { author: true } });
      expect(links.map((l) => l.author.name)).toEqual(["Zed Quill"]);
    });

    it("keeps the old book fields when linking the new authors fails", async () => {
      const book = await seedBook();

      await expect(
        updateBookWithAuthors(
          db.prisma,
          book.id,
          { author: "Zed Quill", authorSort: "Quill, Zed", title: "Changed" },
          { authorNames: ["Zed Quill", "Zed Quill"], userId, orphanedSeriesId: null },
        ),
      ).rejects.toThrow();

      const after = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
      expect(after.author).toBe("Ada Marsh");
      expect(after.title).toBe("Tide One");
    });

    it("keeps the old author links when linking the new authors fails", async () => {
      const book = await seedBook();

      await expect(
        updateBookWithAuthors(
          db.prisma,
          book.id,
          { author: "Zed Quill", authorSort: "Quill, Zed" },
          { authorNames: ["Zed Quill", "Zed Quill"], userId, orphanedSeriesId: null },
        ),
      ).rejects.toThrow();

      const links = await db.prisma.bookAuthor.findMany({ where: { bookId: book.id }, include: { author: true } });
      expect(links.map((l) => l.author.name)).toEqual(["Ada Marsh"]);
    });

    it("deletes the old series when the book no longer belongs to it", async () => {
      const series = await db.prisma.series.create({ data: { name: "Tides", nameSort: "tides", userId } });
      const book = await createBookWithAuthors(
        db.prisma,
        { ...newBookData(), seriesId: series.id },
        ["Ada Marsh"],
        userId,
      );

      await updateBookWithAuthors(
        db.prisma,
        book.id,
        { seriesId: null },
        { authorNames: null, userId, orphanedSeriesId: series.id },
      );

      expect(await db.prisma.series.count()).toBe(0);
    });
  });
});
