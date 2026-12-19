import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "@/lib/test-database";

import { applyMetadataUpdates } from "./calibre-sync-apply";
import type { CalibreBookSync } from "./calibre-sync-reader";
import { computeResults, type BookshelfBook } from "./calibre-sync-results";

function calibreBook(calibreId: number, seriesIndex: number): CalibreBookSync {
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
