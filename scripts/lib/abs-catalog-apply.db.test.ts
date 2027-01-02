import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { seedBook, seedUser } from "@/lib/test-utils";

import { applyCatalogCreates, applyLinks } from "./abs-catalog-apply";
import type { AbsCatalogBook } from "./abs-catalog-reader";
import type { CatalogCreate } from "./abs-catalog-results";

const NO_FILES = async (): Promise<{ coverUrl: null; pageCount: null }> => ({ coverUrl: null, pageCount: null });

function toCreate(overrides: Partial<AbsCatalogBook> = {}): CatalogCreate {
  const item: AbsCatalogBook = {
    absItemId: "li_1",
    title: "Saltmarch",
    author: "Ada Marsh",
    authors: [{ name: "Ada Marsh" }],
    seriesName: "Tides",
    seriesIndex: 1,
    isbn: "9780000000001",
    publishedYear: 2019,
    summary: "A summary.",
    tags: ["fantasy", "Unabridged"],
    hasAudiobook: true,
    hasEbook: false,
    addedAt: 1,
    ...overrides,
  };
  return { item, ebookItemId: null };
}

describe("ABS catalog apply steps against a real database", () => {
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

  describe("applyCatalogCreates", () => {
    it("creates a To Read book with Audiobookshelf's details", async () => {
      const user = await seedUser(db.prisma);

      const errors = await applyCatalogCreates(db.prisma, [toCreate()], user.id, async () => ({
        coverUrl: "https://blob.example/cover",
        pageCount: 321,
      }));

      expect(errors).toEqual([]);
      const row = await db.prisma.book.findFirstOrThrow({
        include: { series: true, genres: true, readingProgresses: true },
      });
      expect(row).toMatchObject({
        title: "Saltmarch",
        author: "Ada Marsh",
        absItemId: "li_1",
        calibreId: null,
        series: { name: "Tides" },
        seriesIndex: 1,
        isbn: "9780000000001",
        publishedYear: 2019,
        summary: "A summary.",
        coverUrl: "https://blob.example/cover",
        pageCount: 321,
        status: "TO_READ",
        progress: 0,
        genres: [{ name: "Fantasy" }],
        readingProgresses: [],
      });
    });

    it("carries on after a book whose series number is taken", async () => {
      const user = await seedUser(db.prisma);
      const books = [
        toCreate(),
        toCreate({ absItemId: "li_2", title: "Clash", isbn: null }),
        toCreate({ absItemId: "li_3", title: "Third", isbn: null, seriesIndex: 3 }),
      ];

      const errors = await applyCatalogCreates(db.prisma, books, user.id, NO_FILES);

      expect(errors).toEqual([expect.stringMatching(/Clash.*Fix the series index in Audiobookshelf/)]);
      expect(await db.prisma.book.count()).toBe(2);
    });
  });

  describe("applyLinks", () => {
    it("stores the item id without moving the book up in Recently updated", async () => {
      const user = await seedUser(db.prisma);
      const updatedAt = new Date("2026-01-01T00:00:00Z");
      const book = await seedBook(db.prisma, user.id, { updatedAt });

      const errors = await applyLinks(db.prisma, [{ bookshelfBook: book, newAbsItemId: "li_1" }]);

      expect(errors).toEqual([]);
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id } });
      expect([row.absItemId, row.updatedAt]).toEqual(["li_1", updatedAt]);
    });
  });
});
