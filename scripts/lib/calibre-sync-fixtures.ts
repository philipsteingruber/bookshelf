import type { Prisma } from "@/generated/prisma/client";

import type { CalibreBookSync } from "./calibre-sync-reader";
import type { BookshelfBook } from "./calibre-sync-results";

/** A Calibre book with no series, rating, progress or tags; override what a test is about. */
export function calibreBookSync(overrides: Partial<CalibreBookSync> = {}): CalibreBookSync {
  const calibreId = overrides.calibreId ?? 1;
  return {
    calibreId,
    title: `Tide ${calibreId}`,
    author: "Ada Marsh",
    authors: [{ name: "Ada Marsh", sort: "Marsh, Ada" }],
    seriesName: null,
    seriesIndex: null,
    goodreadsId: null,
    isbn: null,
    publishedYear: null,
    summary: null,
    rating: null,
    steamLevel: null,
    coverPath: null,
    bookFilePath: null,
    readStatus: 0,
    readPercent: null,
    progressUpdatedAt: null,
    datestarted: null,
    dnf: false,
    isReadNext: false,
    tags: [],
    ...overrides,
  };
}

type BookRow = Prisma.BookGetPayload<{ include: { series: true; genres: true } }>;

/** The sync's view of a stored book: load the row with `include: { series: true, genres: true }`. */
export function bookshelfBookFrom(row: BookRow): BookshelfBook {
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
    absItemId: row.absItemId,
    publishedYear: row.publishedYear,
    summary: row.summary,
    rating: row.rating,
    steamLevel: row.steamLevel,
    genres: row.genres.map((g) => g.name),
    readingEntries: [],
  };
}
