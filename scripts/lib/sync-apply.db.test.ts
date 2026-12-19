import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";

import { applyBookUpdates } from "./calibre-sync-apply";
import { computeResults } from "./calibre-sync-results";
import type { CalibreBookSync } from "./calibre-sync-reader";
import { applyProgressUpdates } from "./sync-apply";

describe("applyProgressUpdates", () => {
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

  async function seed(progress: number): Promise<{ userId: string; bookId: number }> {
    const user = await db.prisma.user.create({ data: { clerkId: "c1", name: "A", email: "a@example.com" } });
    const book = await db.prisma.book.create({
      data: {
        title: "Tide 1",
        titleSort: "Tide 1",
        author: "Ada Marsh",
        authorSort: "Marsh, Ada",
        userId: user.id,
        calibreId: 1,
        status: "READING",
        progress,
      },
    });
    return { userId: user.id, bookId: book.id };
  }

  it("logs a progress entry with the new progress", async () => {
    const { userId, bookId } = await seed(10);

    const errors = await applyProgressUpdates(
      db.prisma,
      [{ bookshelfBook: { id: bookId, title: "Tide 1" }, newProgress: 55 }],
      userId,
    );

    expect(errors).toEqual([]);
    const book = await db.prisma.book.findUniqueOrThrow({ where: { id: bookId }, select: { progress: true } });
    expect(book.progress).toBe(55);
    const history = await db.prisma.readingProgress.findMany({ select: { kind: true, progress: true } });
    expect(history).toEqual([{ kind: "PROGRESS", progress: 55 }]);
  });

  it("leaves neither the progress entry nor the book's progress changed when the book update fails", async () => {
    const { userId, bookId } = await seed(10);
    // The entry is written first; making the book update fail afterwards shows the entry is rolled back.
    const failingBookUpdate = db.prisma.$extends({
      query: {
        book: {
          update() {
            throw new Error("book update failed");
          },
        },
      },
    }) as unknown as PrismaClient;

    const errors = await applyProgressUpdates(
      failingBookUpdate,
      [{ bookshelfBook: { id: bookId, title: "Tide 1" }, newProgress: 55 }],
      userId,
    );

    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Tide 1");
    expect(await db.prisma.readingProgress.count()).toBe(0);
    const book = await db.prisma.book.findUniqueOrThrow({ where: { id: bookId }, select: { progress: true } });
    expect(book.progress).toBe(10);
  });

  it("still applies the other books when one book's write fails", async () => {
    const { userId, bookId } = await seed(10);

    const errors = await applyProgressUpdates(
      db.prisma,
      [
        { bookshelfBook: { id: bookId + 999, title: "Missing" }, newProgress: 20 },
        { bookshelfBook: { id: bookId, title: "Tide 1" }, newProgress: 55 },
      ],
      userId,
    );

    expect(errors).toHaveLength(1);
    const book = await db.prisma.book.findUniqueOrThrow({ where: { id: bookId }, select: { progress: true } });
    expect(book.progress).toBe(55);
  });

  it("writes the progress entry before the Abandonment when one run does both", async () => {
    const { userId, bookId } = await seed(40);
    const calibre: CalibreBookSync = {
      calibreId: 1,
      title: "Tide 1",
      author: "Ada Marsh",
      authors: [{ name: "Ada Marsh", sort: "Marsh, Ada" }],
      seriesName: null,
      seriesIndex: null,
      goodreadsId: null,
      isbn: null,
      publishedYear: null,
      summary: null,
      rating: null,
      coverPath: null,
      bookFilePath: null,
      readStatus: 2,
      readPercent: 70,
      progressUpdatedAt: new Date("2026-02-01T00:00:00Z"),
      datestarted: null,
      dnf: true,
      isReadNext: false,
      tags: [],
    };
    const book = await db.prisma.book.findUniqueOrThrow({ where: { id: bookId } });
    const results = computeResults(
      [calibre],
      [
        {
          id: book.id,
          title: book.title,
          author: book.author,
          status: book.status,
          progress: book.progress,
          startedAt: null,
          finishedAt: null,
          abandonedAt: null,
          resetAt: null,
          restartedAt: null,
          series: null,
          seriesIndex: null,
          isbn: null,
          calibreId: book.calibreId,
          publishedYear: null,
          summary: null,
          rating: null,
          genres: [],
        },
      ],
    );

    const progressErrors = await applyProgressUpdates(db.prisma, results.progressUpdates, userId);
    const updateErrors = await applyBookUpdates(db.prisma, results.bookUpdates, userId, new Date());

    expect(progressErrors).toEqual([]);
    expect(updateErrors).toEqual([]);
    const history = await db.prisma.readingProgress.findMany({
      orderBy: { createdAt: "asc" },
      select: { kind: true, progress: true },
    });
    expect(history).toEqual([
      { kind: "PROGRESS", progress: 70 },
      { kind: "ABANDONMENT", progress: 70 },
    ]);
  });
});
