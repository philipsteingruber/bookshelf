import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Prisma } from "@/generated/prisma/client";
import type { SteamLevel } from "@/lib/book/steam-level";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { seedBook, seedUser } from "@/lib/test-utils";

import {
  applyBookUpdates,
  applyCreates,
  applyDeletions,
  applyGenreUpdates,
  applyMetadataUpdates,
  applyRatingUpdates,
} from "./calibre-sync-apply";
import { bookshelfBookFrom, calibreBookSync } from "./calibre-sync-fixtures";
import { computeResults, findDeletions, type BookshelfBook } from "./calibre-sync-results";

describe("calibre sync apply steps against a real database", () => {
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

  async function seedCalibreBook(
    userId: string,
    calibreId: number,
    extra: Partial<Prisma.BookUncheckedCreateInput> = {},
  ): Promise<BookshelfBook> {
    const { id } = await seedBook(db.prisma, userId, {
      title: `Tide ${calibreId}`,
      titleSort: `tide ${calibreId}`,
      calibreId,
      ...extra,
    });
    const row = await db.prisma.book.findUniqueOrThrow({ where: { id }, include: { series: true, genres: true } });
    return bookshelfBookFrom(row);
  }

  describe("applyDeletions", () => {
    it("deletes a book whose Calibre book is gone", async () => {
      const user = await seedUser(db.prisma);
      const orphan = await seedCalibreBook(user.id, 9);

      const errors = await applyDeletions(db.prisma, [orphan]);

      expect(errors).toEqual([]);
      expect(await db.prisma.book.count()).toBe(0);
    });

    it("frees an orphan's series slot for a metadata update in the same run", async () => {
      const user = await seedUser(db.prisma);
      const series = await db.prisma.series.create({
        data: { name: "Saltmarch", nameSort: "saltmarch", userId: user.id },
      });
      // Calibre book 9 was deleted and re-imported as book 2; its old row still holds Saltmarch #1.
      const orphan = await seedCalibreBook(user.id, 9, { seriesId: series.id, seriesIndex: 1 });
      const reimported = await seedCalibreBook(user.id, 2);
      const calibre = [calibreBookSync({ calibreId: 2, seriesName: "Saltmarch", seriesIndex: 1 })];
      const results = computeResults(calibre, [orphan, reimported]);
      const deletions = findDeletions(results.notInCalibre, new Set([2]))!;

      await applyDeletions(db.prisma, deletions.deletable);
      const errors = await applyMetadataUpdates(db.prisma, results.metadataUpdates, user.id);

      expect(errors).toEqual([]);
      const books = await db.prisma.book.findMany({ select: { calibreId: true, seriesIndex: true } });
      expect(books).toEqual([{ calibreId: 2, seriesIndex: 1 }]);
    });

    it("reports a book it could not delete", async () => {
      const user = await seedUser(db.prisma);
      const orphan = await seedCalibreBook(user.id, 9);
      const alreadyGone = { ...orphan, id: orphan.id + 1000, title: "Gone Already" };

      const errors = await applyDeletions(db.prisma, [alreadyGone, orphan]);

      expect(errors).toEqual([expect.stringContaining("Gone Already")]);
    });

    it("carries on deleting after a book fails", async () => {
      const user = await seedUser(db.prisma);
      const orphan = await seedCalibreBook(user.id, 9);
      const alreadyGone = { ...orphan, id: orphan.id + 1000, title: "Gone Already" };

      await applyDeletions(db.prisma, [alreadyGone, orphan]);

      expect(await db.prisma.book.count()).toBe(0);
    });
  });

  describe("applyMetadataUpdates", () => {
    it("moves every book of a series renumbered downward in one run", async () => {
      const user = await seedUser(db.prisma);
      const series = await db.prisma.series.create({
        data: { name: "Saltmarch", nameSort: "saltmarch", userId: user.id },
      });
      // The series' first book was removed: Calibre now numbers the other four from 1.
      const bookshelf: BookshelfBook[] = [];
      for (const n of [2, 3, 4, 5]) {
        bookshelf.push(await seedCalibreBook(user.id, n, { seriesId: series.id, seriesIndex: n }));
      }
      // Highest number first: written in ascending order, each book would move
      // into the slot the previous one just freed and never collide.
      const { metadataUpdates } = computeResults(
        [5, 4, 3, 2].map((n) => calibreBookSync({ calibreId: n, seriesName: "Saltmarch", seriesIndex: n - 1 })),
        bookshelf,
      );

      const errors = await applyMetadataUpdates(db.prisma, metadataUpdates, user.id);

      expect(errors).toEqual([]);
      const books = await db.prisma.book.findMany({
        select: { calibreId: true, seriesIndex: true },
        orderBy: { calibreId: "asc" },
      });
      expect(books).toEqual([
        { calibreId: 2, seriesIndex: 1 },
        { calibreId: 3, seriesIndex: 2 },
        { calibreId: 4, seriesIndex: 3 },
        { calibreId: 5, seriesIndex: 4 },
      ]);
    });

    it("moves every book of a series renumbered upward in one run", async () => {
      const user = await seedUser(db.prisma);
      const series = await db.prisma.series.create({
        data: { name: "Saltmarch", nameSort: "saltmarch", userId: user.id },
      });
      const books: BookshelfBook[] = [];
      for (const n of [1, 2, 3]) {
        books.push(await seedCalibreBook(user.id, n, { seriesId: series.id, seriesIndex: n }));
      }
      // A new first book pushes the others up by one.
      const { metadataUpdates } = computeResults(
        [1, 2, 3].map((n) => calibreBookSync({ calibreId: n, seriesName: "Saltmarch", seriesIndex: n + 1 })),
        books,
      );

      const errors = await applyMetadataUpdates(db.prisma, metadataUpdates, user.id);

      expect(errors).toEqual([]);
      const rows = await db.prisma.book.findMany({
        select: { calibreId: true, seriesIndex: true },
        orderBy: { calibreId: "asc" },
      });
      expect(rows).toEqual([
        { calibreId: 1, seriesIndex: 2 },
        { calibreId: 2, seriesIndex: 3 },
        { calibreId: 3, seriesIndex: 4 },
      ]);
    });

    it("deletes a series whose last book moves to another series", async () => {
      const user = await seedUser(db.prisma);
      const old = await db.prisma.series.create({ data: { name: "Old", nameSort: "old", userId: user.id } });
      const book = await seedCalibreBook(user.id, 1, { seriesId: old.id, seriesIndex: 1 });
      const calibre = calibreBookSync({ calibreId: 1, seriesName: "New", seriesIndex: 1 });
      const { metadataUpdates } = computeResults([calibre], [book]);

      const errors = await applyMetadataUpdates(db.prisma, metadataUpdates, user.id);

      expect(errors).toEqual([]);
      const names = await db.prisma.series.findMany({ select: { name: true } });
      expect(names).toEqual([{ name: "New" }]);
    });

    it("deletes an author whose only book changes author", async () => {
      const user = await seedUser(db.prisma);
      const book = await seedCalibreBook(user.id, 1);
      const ada = await db.prisma.author.create({ data: { name: "Ada Marsh", sort: "Marsh, Ada", userId: user.id } });
      await db.prisma.bookAuthor.create({ data: { bookId: book.id, authorId: ada.id, order: 0 } });
      const calibre = calibreBookSync({
        calibreId: 1,
        author: "Bea Quill",
        authors: [{ name: "Bea Quill", sort: "Quill, Bea" }],
      });
      const { metadataUpdates } = computeResults([calibre], [book]);

      const errors = await applyMetadataUpdates(db.prisma, metadataUpdates, user.id);

      expect(errors).toEqual([]);
      const authors = await db.prisma.author.findMany({ select: { name: true } });
      expect(authors).toEqual([{ name: "Bea Quill" }]);
    });

    it("reports one failing book and still applies the others", async () => {
      const user = await seedUser(db.prisma);
      await seedCalibreBook(user.id, 9, { isbn: "9780000000002" });
      const failing = await seedCalibreBook(user.id, 1);
      const fine = await seedCalibreBook(user.id, 2);
      const calibreFailing = calibreBookSync({ calibreId: 1, isbn: "9780000000002" });
      const calibreFine = calibreBookSync({ calibreId: 2, summary: "A new summary" });
      const { metadataUpdates } = computeResults([calibreFailing, calibreFine], [failing, fine]);

      const errors = await applyMetadataUpdates(db.prisma, metadataUpdates, user.id);

      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("Tide 1");
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: fine.id }, select: { summary: true } });
      expect(row.summary).toBe("A new summary");
    });

    async function steamLevelAfterSync(stored: SteamLevel, inCalibre: SteamLevel | null): Promise<number | null> {
      const user = await seedUser(db.prisma);
      const book = await seedCalibreBook(user.id, 1, { steamLevel: stored });
      const { metadataUpdates } = computeResults([calibreBookSync({ calibreId: 1, steamLevel: inCalibre })], [book]);
      await applyMetadataUpdates(db.prisma, metadataUpdates, user.id);
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { steamLevel: true } });
      return row.steamLevel;
    }

    it("replaces a book's Steam Level with Calibre's", async () => {
      expect(await steamLevelAfterSync(2, 4)).toBe(4);
    });

    it("clears the Steam Level of a book that has none in Calibre", async () => {
      expect(await steamLevelAfterSync(2, null)).toBeNull();
    });
  });

  describe("applyCreates", () => {
    const syncedAt = new Date("2026-03-01T12:00:00Z");
    const noCover = async (): Promise<string | null> => null;

    // Two author entries with one name resolve to the same Author row, so linking them to the book breaks the
    // unique (book, author) pair, after the book and the Author row were already written.
    const repeatedAuthor = [
      { name: "Ada Marsh", sort: "Marsh, Ada" },
      { name: "Ada Marsh", sort: "Marsh, Ada" },
    ];

    it("leaves no book when linking its authors fails", async () => {
      const user = await seedUser(db.prisma);
      const book = calibreBookSync({ authors: repeatedAuthor, readStatus: 2, readPercent: 40 });

      const errors = await applyCreates(db.prisma, [book], user.id, new Map(), syncedAt, noCover);

      expect(errors).toHaveLength(1);
      expect(await db.prisma.book.count()).toBe(0);
    });

    it("leaves no author rows when linking a book's authors fails", async () => {
      const user = await seedUser(db.prisma);
      const book = calibreBookSync({ authors: repeatedAuthor });

      await applyCreates(db.prisma, [book], user.id, new Map(), syncedAt, noCover);

      expect(await db.prisma.author.count()).toBe(0);
    });

    it("writes a new DNF book's progress entry before its Abandonment entry", async () => {
      const user = await seedUser(db.prisma);
      const book = calibreBookSync({ readStatus: 2, readPercent: 40, dnf: true });

      const errors = await applyCreates(db.prisma, [book], user.id, new Map(), syncedAt, noCover);

      expect(errors).toEqual([]);
      const history = await db.prisma.readingProgress.findMany({
        select: { kind: true, progress: true, createdAt: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      expect(history).toEqual([
        { kind: "PROGRESS", progress: 40, createdAt: syncedAt },
        { kind: "ABANDONMENT", progress: 40, createdAt: syncedAt },
      ]);
    });

    it("refuses a second book with the same Calibre id for the user", async () => {
      const user = await seedUser(db.prisma);
      const first = calibreBookSync({ calibreId: 7 });
      const second = calibreBookSync({ calibreId: 7, title: "Other" });

      const errors = await applyCreates(db.prisma, [first, second], user.id, new Map(), syncedAt, noCover);

      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("Other");
      expect(await db.prisma.book.count()).toBe(1);
    });

    it("reports a series conflict when two books share a series number", async () => {
      const user = await seedUser(db.prisma);
      const first = calibreBookSync({ calibreId: 1, seriesName: "Saltmarch", seriesIndex: 2 });
      const second = calibreBookSync({ calibreId: 2, title: "Other", seriesName: "Saltmarch", seriesIndex: 2 });

      const errors = await applyCreates(db.prisma, [first, second], user.id, new Map(), syncedAt, noCover);

      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("Series conflict");
      expect(errors[0]).toContain("Saltmarch");
    });

    it("refuses a second book with the same ISBN for the user", async () => {
      const user = await seedUser(db.prisma);
      const first = calibreBookSync({ calibreId: 1, isbn: "9780000000002" });
      const second = calibreBookSync({ calibreId: 2, title: "Other", isbn: "9780000000002" });

      const errors = await applyCreates(db.prisma, [first, second], user.id, new Map(), syncedAt, noCover);

      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("Other");
      expect(await db.prisma.book.count()).toBe(1);
    });

    it("stores the cover URL the injected upload returns", async () => {
      const user = await seedUser(db.prisma);
      const book = calibreBookSync({ coverPath: "/covers/1.jpg" });

      await applyCreates(db.prisma, [book], user.id, new Map(), syncedAt, async () => "https://blob.example/c.jpg");

      const created = await db.prisma.book.findFirstOrThrow({ select: { coverUrl: true } });
      expect(created.coverUrl).toBe("https://blob.example/c.jpg");
    });

    it("imports a book with a half-star Calibre rating as a half star", async () => {
      const user = await seedUser(db.prisma);
      const book = calibreBookSync({ rating: 9 });

      const errors = await applyCreates(db.prisma, [book], user.id, new Map(), syncedAt, noCover);

      expect(errors).toEqual([]);
      const created = await db.prisma.book.findFirstOrThrow({ select: { rating: true } });
      expect(created.rating).toBe(4.5);
    });

    it("imports a book with its Steam Level", async () => {
      const user = await seedUser(db.prisma);

      await applyCreates(db.prisma, [calibreBookSync({ steamLevel: 3 })], user.id, new Map(), syncedAt, noCover);

      const created = await db.prisma.book.findFirstOrThrow({ select: { steamLevel: true } });
      expect(created.steamLevel).toBe(3);
    });
  });

  describe("applyGenreUpdates", () => {
    it("keeps a Private Genre private when the sync re-applies the book's genres", async () => {
      const user = await seedUser(db.prisma);
      const book = await seedCalibreBook(user.id, 1);
      await db.prisma.genre.create({ data: { name: "Fantasy", isPrivate: true, userId: user.id } });
      const calibre = calibreBookSync({ tags: ["Fantasy"] });
      const { genreUpdates } = computeResults([calibre], [book]);

      const errors = await applyGenreUpdates(db.prisma, genreUpdates, user.id);

      expect(errors).toEqual([]);
      const genre = await db.prisma.genre.findFirstOrThrow({ where: { name: "Fantasy" } });
      expect(genre.isPrivate).toBe(true);
      expect(await db.prisma.genre.count()).toBe(1);
      const linked = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { genres: true } });
      expect(linked.genres.map((g) => g.name)).toEqual(["Fantasy"]);
    });

    it("replaces a book's genre links instead of adding to them", async () => {
      const user = await seedUser(db.prisma);
      const genre = await db.prisma.genre.create({ data: { name: "Fantasy", userId: user.id } });
      const book = await seedCalibreBook(user.id, 1, { genres: { connect: { id: genre.id } } });
      const calibre = calibreBookSync({ tags: ["Horror"] });
      const { genreUpdates } = computeResults([calibre], [book]);

      const errors = await applyGenreUpdates(db.prisma, genreUpdates, user.id);

      expect(errors).toEqual([]);
      const linked = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { genres: true } });
      expect(linked.genres.map((g) => g.name)).toEqual(["Horror"]);
    });
  });

  describe("applyRatingUpdates", () => {
    it("writes Calibre's rating, halved to the five-star scale, onto an unrated book", async () => {
      const user = await seedUser(db.prisma);
      const book = await seedCalibreBook(user.id, 1);
      const calibre = calibreBookSync({ rating: 8 });
      const { ratingUpdates } = computeResults([calibre], [book]);

      const errors = await applyRatingUpdates(db.prisma, ratingUpdates);

      expect(errors).toEqual([]);
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { rating: true } });
      expect(row.rating).toBe(4);
    });

    it("writes a half-star Calibre rating onto an unrated book as a half star", async () => {
      const user = await seedUser(db.prisma);
      const book = await seedCalibreBook(user.id, 1);
      const calibre = calibreBookSync({ rating: 9 });
      const { ratingUpdates } = computeResults([calibre], [book]);

      const errors = await applyRatingUpdates(db.prisma, ratingUpdates);

      expect(errors).toEqual([]);
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { rating: true } });
      expect(row.rating).toBe(4.5);
    });
  });

  describe("applyBookUpdates", () => {
    it("records an Abandonment entry carrying the book's progress when the sync marks it DNF", async () => {
      const user = await seedUser(db.prisma);
      const book = await seedCalibreBook(user.id, 1, { status: "READING", progress: 40 });
      const calibre = calibreBookSync({ readStatus: 2, readPercent: 40, dnf: true });
      const { bookUpdates } = computeResults([calibre], [book]);
      const abandonedAt = new Date("2026-03-01T12:00:00Z");

      const errors = await applyBookUpdates(db.prisma, bookUpdates, user.id, abandonedAt);

      expect(errors).toEqual([]);
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { status: true } });
      expect(row.status).toBe("DNF");
      const history = await db.prisma.readingProgress.findMany({
        select: { kind: true, progress: true, createdAt: true },
      });
      expect(history).toEqual([{ kind: "ABANDONMENT", progress: 40, createdAt: abandonedAt }]);
    });

    it("keeps a book's Abandonment entries when the sync moves it out of DNF", async () => {
      const user = await seedUser(db.prisma);
      const book = await seedCalibreBook(user.id, 1, { status: "DNF", progress: 40 });
      await db.prisma.readingProgress.create({
        data: { userId: user.id, bookId: book.id, progress: 40, kind: "ABANDONMENT" },
      });
      const calibre = calibreBookSync({
        readStatus: 1,
        readPercent: 100,
        progressUpdatedAt: new Date("2026-02-01T00:00:00Z"),
      });
      const { bookUpdates } = computeResults([calibre], [{ ...book, abandonedAt: new Date("2026-01-01T00:00:00Z") }]);

      const errors = await applyBookUpdates(db.prisma, bookUpdates, user.id, new Date());

      expect(errors).toEqual([]);
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { status: true } });
      expect(row.status).toBe("READ");
      expect(await db.prisma.readingProgress.count({ where: { kind: "ABANDONMENT" } })).toBe(1);
    });
  });
});
