import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { PrismaClient } from "@/generated/prisma/client";
import { createTestDatabase, type TestDatabase } from "@/lib/test-database";
import { seedBook, seedUser } from "@/lib/test-utils";

import { applyBookUpdates } from "./calibre-sync-apply";
import { computeResults } from "./calibre-sync-results";
import { bookshelfBookFrom, calibreBookSync } from "./calibre-sync-fixtures";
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
    const user = await seedUser(db.prisma);
    const book = await seedBook(db.prisma, user.id, { calibreId: 1, status: "READING", progress });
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
    const calibre = calibreBookSync({
      title: "Tide 1",
      readStatus: 2,
      readPercent: 70,
      progressUpdatedAt: new Date("2026-02-01T00:00:00Z"),
      dnf: true,
    });
    const book = await db.prisma.book.findUniqueOrThrow({
      where: { id: bookId },
      include: { series: true, genres: true },
    });
    const results = computeResults([calibre], [bookshelfBookFrom(book)]);

    const progressErrors = await applyProgressUpdates(db.prisma, results.progressUpdates, userId);
    const updateErrors = await applyBookUpdates(db.prisma, results.bookUpdates, userId, new Date());

    expect(progressErrors).toEqual([]);
    expect(updateErrors).toEqual([]);
    const history = await db.prisma.readingProgress.findMany({
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { kind: true, progress: true },
    });
    expect(history).toEqual([
      { kind: "PROGRESS", progress: 70 },
      { kind: "ABANDONMENT", progress: 70 },
    ]);
  });
});
