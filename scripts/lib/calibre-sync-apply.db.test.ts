import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { Prisma } from "@/generated/prisma/client";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";

import {
  applyBookUpdates,
  applyCreates,
  applyGenreUpdates,
  applyMetadataUpdates,
  applyRatingUpdates,
} from "./calibre-sync-apply";
import type { CalibreBookSync } from "./calibre-sync-reader";
import { computeResults, type BookshelfBook } from "./calibre-sync-results";

function calibreBook(calibreId: number, seriesIndex: number | null): CalibreBookSync {
  return {
    calibreId,
    title: `Tide ${calibreId}`,
    author: "Ada Marsh",
    authors: [{ name: "Ada Marsh", sort: "Marsh, Ada" }],
    seriesName: "Saltmarch",
    seriesIndex,
    goodreadsId: null,
    isbn: null,
    publishedYear: null,
    summary: null,
    rating: null,
    coverPath: null,
    bookFilePath: null,
    readStatus: 0,
    readPercent: null,
    progressUpdatedAt: null,
    datestarted: null,
    dnf: false,
    isReadNext: false,
    tags: [],
  };
}

describe("applyMetadataUpdates", () => {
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

  it("moves every book of a series renumbered downward in one run", async () => {
    const user = await db.prisma.user.create({ data: { clerkId: "c1", name: "A", email: "a@example.com" } });
    const series = await db.prisma.series.create({
      data: { name: "Saltmarch", nameSort: "saltmarch", userId: user.id },
    });
    // The series' first book was removed: Calibre now numbers the other four from 1.
    const bookshelf: BookshelfBook[] = [];
    for (const n of [2, 3, 4, 5]) {
      const row = await db.prisma.book.create({
        data: {
          title: `Tide ${n}`,
          titleSort: `Tide ${n}`,
          author: "Ada Marsh",
          authorSort: "Marsh, Ada",
          userId: user.id,
          seriesId: series.id,
          seriesIndex: n,
          calibreId: n,
        },
      });
      bookshelf.push({
        id: row.id,
        title: row.title,
        author: row.author,
        status: row.status,
        progress: row.progress,
        startedAt: null,
        finishedAt: null,
        abandonedAt: null,
        resetAt: null,
        restartedAt: null,
        series: { id: series.id, name: series.name },
        seriesIndex: n,
        isbn: null,
        calibreId: n,
        publishedYear: null,
        summary: null,
        rating: null,
        genres: [],
      });
    }
    // Highest number first: written in ascending order, each book would move
    // into the slot the previous one just freed and never collide.
    const { metadataUpdates } = computeResults(
      [5, 4, 3, 2].map((n) => calibreBook(n, n - 1)),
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
});

describe("applyCreates", () => {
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

  const syncedAt = new Date("2026-03-01T12:00:00Z");
  const noCover = async (): Promise<string | null> => null;

  async function seedUser(): Promise<string> {
    const user = await db.prisma.user.create({ data: { clerkId: "c1", name: "A", email: "a@example.com" } });
    return user.id;
  }

  it("leaves no book, author links or progress entries when the last step fails", async () => {
    const userId = await seedUser();
    // The progress entry carries the sync date; an invalid one makes that write
    // fail, after the book and its author links were already written. (Nothing
    // else about a progress entry can fail: it repeats the book's own values.)
    const book = { ...calibreBook(1, null), seriesName: null, readStatus: 2, readPercent: 40 };

    const errors = await applyCreates(db.prisma, [book], userId, new Map(), new Date(Number.NaN), noCover);

    expect(errors).toHaveLength(1);
    expect(await db.prisma.book.count()).toBe(0);
    expect(await db.prisma.bookAuthor.count()).toBe(0);
    expect(await db.prisma.readingProgress.count()).toBe(0);
  });

  it("writes a new DNF book's progress entry before its Abandonment entry", async () => {
    const userId = await seedUser();
    const book = { ...calibreBook(1, null), seriesName: null, readStatus: 2, readPercent: 40, dnf: true };

    const errors = await applyCreates(db.prisma, [book], userId, new Map(), syncedAt, noCover);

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
    const userId = await seedUser();
    const first = { ...calibreBook(7, null), seriesName: null };
    const second = { ...calibreBook(7, null), title: "Other", seriesName: null };

    const errors = await applyCreates(db.prisma, [first, second], userId, new Map(), syncedAt, noCover);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Other");
    expect(await db.prisma.book.count()).toBe(1);
  });

  it("refuses a second book with the same ISBN for the user", async () => {
    const userId = await seedUser();
    const first = { ...calibreBook(1, null), seriesName: null, isbn: "9780000000002" };
    const second = { ...calibreBook(2, null), title: "Other", seriesName: null, isbn: "9780000000002" };

    const errors = await applyCreates(db.prisma, [first, second], userId, new Map(), syncedAt, noCover);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Other");
    expect(await db.prisma.book.count()).toBe(1);
  });

  it("stores the cover URL the injected upload returns", async () => {
    const userId = await seedUser();
    const book = { ...calibreBook(1, null), seriesName: null, coverPath: "/covers/1.jpg" };

    await applyCreates(db.prisma, [book], userId, new Map(), syncedAt, async () => "https://blob.example/c.jpg");

    const created = await db.prisma.book.findFirstOrThrow({ select: { coverUrl: true } });
    expect(created.coverUrl).toBe("https://blob.example/c.jpg");
  });
});

type BookRow = Prisma.BookGetPayload<{ include: { series: true; genres: true } }>;

function bookshelfBookFrom(row: BookRow): BookshelfBook {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    status: row.status,
    progress: row.progress,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    abandonedAt: null,
    resetAt: null,
    restartedAt: null,
    series: row.series ? { id: row.series.id, name: row.series.name } : null,
    seriesIndex: row.seriesIndex,
    isbn: row.isbn,
    calibreId: row.calibreId,
    publishedYear: row.publishedYear,
    summary: row.summary,
    rating: row.rating,
    genres: row.genres.map((g) => g.name),
  };
}

describe("apply steps against a real database", () => {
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

  async function seedUser(): Promise<string> {
    const user = await db.prisma.user.create({ data: { clerkId: "c1", name: "A", email: "a@example.com" } });
    return user.id;
  }

  async function seedBook(
    userId: string,
    calibreId: number,
    extra: Partial<Prisma.BookUncheckedCreateInput> = {},
  ): Promise<BookshelfBook> {
    const row = await db.prisma.book.create({
      data: {
        title: `Tide ${calibreId}`,
        titleSort: `Tide ${calibreId}`,
        author: "Ada Marsh",
        authorSort: "Marsh, Ada",
        userId,
        calibreId,
        ...extra,
      },
      include: { series: true, genres: true },
    });
    return bookshelfBookFrom(row);
  }

  describe("applyGenreUpdates", () => {
    it("keeps a Private Genre private when the sync re-applies the book's genres", async () => {
      const userId = await seedUser();
      const book = await seedBook(userId, 1);
      await db.prisma.genre.create({ data: { name: "Fantasy", isPrivate: true, userId } });
      const calibre = { ...calibreBook(1, null), seriesName: null, tags: ["Fantasy"] };
      const { genreUpdates } = computeResults([calibre], [book]);

      const errors = await applyGenreUpdates(db.prisma, genreUpdates, userId);

      expect(errors).toEqual([]);
      const genre = await db.prisma.genre.findFirstOrThrow({ where: { name: "Fantasy" } });
      expect(genre.isPrivate).toBe(true);
      expect(await db.prisma.genre.count()).toBe(1);
      const linked = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { genres: true } });
      expect(linked.genres.map((g) => g.name)).toEqual(["Fantasy"]);
    });

    it("replaces a book's genre links instead of adding to them", async () => {
      const userId = await seedUser();
      const genre = await db.prisma.genre.create({ data: { name: "Fantasy", userId } });
      const book = await seedBook(userId, 1, { genres: { connect: { id: genre.id } } });
      const calibre = { ...calibreBook(1, null), seriesName: null, tags: ["Horror"] };
      const { genreUpdates } = computeResults([calibre], [{ ...book, genres: ["Fantasy"] }]);

      const errors = await applyGenreUpdates(db.prisma, genreUpdates, userId);

      expect(errors).toEqual([]);
      const linked = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { genres: true } });
      expect(linked.genres.map((g) => g.name)).toEqual(["Horror"]);
    });
  });

  describe("applyRatingUpdates", () => {
    it("writes Calibre's rating, halved to the five-star scale, onto an unrated book", async () => {
      const userId = await seedUser();
      const book = await seedBook(userId, 1);
      const calibre = { ...calibreBook(1, null), seriesName: null, rating: 8 };
      const { ratingUpdates } = computeResults([calibre], [book]);

      const errors = await applyRatingUpdates(db.prisma, ratingUpdates);

      expect(errors).toEqual([]);
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { rating: true } });
      expect(row.rating).toBe(4);
    });
  });

  describe("applyBookUpdates", () => {
    it("records an Abandonment entry carrying the book's progress when the sync marks it DNF", async () => {
      const userId = await seedUser();
      const book = await seedBook(userId, 1, { status: "READING", progress: 40 });
      const calibre = { ...calibreBook(1, null), seriesName: null, readStatus: 2, readPercent: 40, dnf: true };
      const { bookUpdates } = computeResults([calibre], [book]);
      const abandonedAt = new Date("2026-03-01T12:00:00Z");

      const errors = await applyBookUpdates(db.prisma, bookUpdates, userId, abandonedAt);

      expect(errors).toEqual([]);
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { status: true } });
      expect(row.status).toBe("DNF");
      const history = await db.prisma.readingProgress.findMany({
        select: { kind: true, progress: true, createdAt: true },
      });
      expect(history).toEqual([{ kind: "ABANDONMENT", progress: 40, createdAt: abandonedAt }]);
    });

    it("keeps a book's Abandonment entries when the sync moves it out of DNF", async () => {
      const userId = await seedUser();
      const book = await seedBook(userId, 1, { status: "DNF", progress: 40 });
      await db.prisma.readingProgress.create({ data: { userId, bookId: book.id, progress: 40, kind: "ABANDONMENT" } });
      const calibre = {
        ...calibreBook(1, null),
        seriesName: null,
        readStatus: 1,
        readPercent: 100,
        progressUpdatedAt: new Date("2026-02-01T00:00:00Z"),
      };
      const { bookUpdates } = computeResults([calibre], [{ ...book, abandonedAt: new Date("2026-01-01T00:00:00Z") }]);

      const errors = await applyBookUpdates(db.prisma, bookUpdates, userId, new Date());

      expect(errors).toEqual([]);
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: book.id }, select: { status: true } });
      expect(row.status).toBe("READ");
      expect(await db.prisma.readingProgress.count({ where: { kind: "ABANDONMENT" } })).toBe(1);
    });
  });

  describe("applyMetadataUpdates", () => {
    it("moves every book of a series renumbered upward in one run", async () => {
      const userId = await seedUser();
      const series = await db.prisma.series.create({ data: { name: "Saltmarch", nameSort: "saltmarch", userId } });
      const books: BookshelfBook[] = [];
      for (const n of [1, 2, 3]) {
        books.push(await seedBook(userId, n, { seriesId: series.id, seriesIndex: n }));
      }
      const withSeries = books.map((b) => ({ ...b, series: { id: series.id, name: series.name } }));
      // A new first book pushes the others up by one.
      const { metadataUpdates } = computeResults(
        [1, 2, 3].map((n) => calibreBook(n, n + 1)),
        withSeries,
      );

      const errors = await applyMetadataUpdates(db.prisma, metadataUpdates, userId);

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
      const userId = await seedUser();
      const old = await db.prisma.series.create({ data: { name: "Old", nameSort: "old", userId } });
      const book = await seedBook(userId, 1, { seriesId: old.id, seriesIndex: 1 });
      const bookshelf = { ...book, series: { id: old.id, name: "Old" } };
      const calibre = { ...calibreBook(1, 1), seriesName: "New" };
      const { metadataUpdates } = computeResults([calibre], [bookshelf]);

      const errors = await applyMetadataUpdates(db.prisma, metadataUpdates, userId);

      expect(errors).toEqual([]);
      const names = await db.prisma.series.findMany({ select: { name: true } });
      expect(names).toEqual([{ name: "New" }]);
    });

    it("deletes an author whose only book changes author", async () => {
      const userId = await seedUser();
      const book = await seedBook(userId, 1);
      const ada = await db.prisma.author.create({ data: { name: "Ada Marsh", sort: "Marsh, Ada", userId } });
      await db.prisma.bookAuthor.create({ data: { bookId: book.id, authorId: ada.id, order: 0 } });
      const calibre = {
        ...calibreBook(1, null),
        seriesName: null,
        author: "Bea Quill",
        authors: [{ name: "Bea Quill", sort: "Quill, Bea" }],
      };
      const { metadataUpdates } = computeResults([calibre], [book]);

      const errors = await applyMetadataUpdates(db.prisma, metadataUpdates, userId);

      expect(errors).toEqual([]);
      const authors = await db.prisma.author.findMany({ select: { name: true } });
      expect(authors).toEqual([{ name: "Bea Quill" }]);
    });

    it("reports one failing book and still applies the others", async () => {
      const userId = await seedUser();
      await seedBook(userId, 9, { isbn: "9780000000002" });
      const failing = await seedBook(userId, 1);
      const fine = await seedBook(userId, 2);
      const calibreFailing = { ...calibreBook(1, null), seriesName: null, isbn: "9780000000002" };
      const calibreFine = { ...calibreBook(2, null), seriesName: null, summary: "A new summary" };
      const { metadataUpdates } = computeResults([calibreFailing, calibreFine], [failing, fine]);

      const errors = await applyMetadataUpdates(db.prisma, metadataUpdates, userId);

      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain("Tide 1");
      const row = await db.prisma.book.findUniqueOrThrow({ where: { id: fine.id }, select: { summary: true } });
      expect(row.summary).toBe("A new summary");
    });
  });
});
