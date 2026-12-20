import { del } from "@vercel/blob";

import type { PrismaClient } from "@/generated/prisma/client";
import { isBlobUrl } from "@/lib/common/cover-utils";

import { cleanupOrphanedAuthors } from "./author-utils";
import { cleanupOrphanedSeries } from "./series-utils";

/** What happened to a deleted book's Blob cover: `error` is null once it is deleted. Null when the book had none. */
export type CoverDeletion = { url: string; error: unknown } | null;

/**
 * Deletes a book (its child rows cascade), then the series and authors it leaves without books, then its cover
 * blob. The cover is best-effort: a failed blob deletion is returned, not thrown, since the book is already gone.
 */
export async function deleteBookWithCleanup(db: PrismaClient, bookId: number): Promise<CoverDeletion> {
  const book = await db.book.findUnique({ where: { id: bookId }, select: { seriesId: true, coverUrl: true } });
  if (!book) throw new Error(`Book ${bookId} not found`);
  // BookAuthor rows cascade with the book but Author rows don't: read the linked ids before the delete.
  const linkedAuthors = await db.bookAuthor.findMany({ where: { bookId }, select: { authorId: true } });

  await db.book.delete({ where: { id: bookId } });
  if (book.seriesId) {
    await cleanupOrphanedSeries(db, book.seriesId);
  }
  await cleanupOrphanedAuthors(
    db,
    linkedAuthors.map((a) => a.authorId),
  );

  if (!book.coverUrl || !isBlobUrl(book.coverUrl)) return null;
  try {
    await del(book.coverUrl);
    return { url: book.coverUrl, error: null };
  } catch (error) {
    return { url: book.coverUrl, error };
  }
}
