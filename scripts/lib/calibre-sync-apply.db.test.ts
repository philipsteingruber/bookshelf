import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "@/lib/test-database";

import { applyCreates, applyMetadataUpdates } from "./calibre-sync-apply";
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
