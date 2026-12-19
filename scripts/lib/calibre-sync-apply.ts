import type { PrismaClient } from "@/generated/prisma/client";
import { cleanupOrphanedSeries, computeAuthorFields, createTitleSort, syncBookAuthors, upsertSeries } from "@/lib/book";

import { extractErrorMessage } from "./calibre-constants";
import { bookIdsToClearSeriesIndex, type MetadataUpdate } from "./calibre-sync-results";

// Writes the Calibre sync's metadata updates. Takes the client as a parameter so
// database tests can run it against an in-process Postgres. Returns one error
// string per book (or step) that failed; the rest still apply.
export async function applyMetadataUpdates(
  db: PrismaClient,
  metadataUpdates: MetadataUpdate[],
  userId: string,
): Promise<string[]> {
  const errors: string[] = [];
  // Cleared in its own statement, not one transaction with the writes below,
  // so one bad book can't block every other book's metadata update. A cleared
  // book whose write then fails keeps a null number until the next sync, which
  // still finds it by Calibre id or ISBN (a row matched only by composite key
  // already has Calibre's series and number, so it is never cleared).
  const clearIds = bookIdsToClearSeriesIndex(metadataUpdates);
  if (clearIds.length > 0) {
    try {
      await db.book.updateMany({ where: { id: { in: clearIds } }, data: { seriesIndex: null } });
    } catch (err) {
      // Not fatal: the per-book writes below still run, and any that collide
      // are reported and retried on the next sync. Throwing here would skip
      // the rating, genre and progress updates that follow.
      errors.push(`Failed to clear series numbers before renumbering: ${extractErrorMessage(err)}`);
    }
  }
  for (const {
    calibreBook,
    bookshelfBook,
    newTitle,
    newAuthor,
    newIsbn,
    newPublishedYear,
    newSummary,
    newCalibreId,
    newSeries,
  } of metadataUpdates) {
    try {
      const data: {
        title?: string;
        titleSort?: string;
        author?: string;
        authorSort?: string;
        isbn?: string;
        calibreId?: number;
        publishedYear?: number;
        summary?: string;
        seriesId?: string | null;
        seriesIndex?: number | null;
      } = {};
      if (newTitle !== null) {
        data.title = newTitle;
        data.titleSort = createTitleSort(newTitle);
      }
      if (newAuthor !== null) {
        const authorNames = calibreBook.authors.map((a) => a.name);
        const fields = computeAuthorFields(authorNames);
        data.author = fields.author;
        data.authorSort = fields.authorSort;
      }
      if (newIsbn !== null) data.isbn = newIsbn;
      if (newCalibreId !== null) data.calibreId = newCalibreId;
      if (newPublishedYear !== null) data.publishedYear = newPublishedYear;
      if (newSummary !== null) data.summary = newSummary;

      const oldSeriesId = bookshelfBook.series?.id ?? null;

      await db.$transaction(async (tx) => {
        // Resolved inside the transaction so the upsert and the book write
        // that references its id can't drift apart under a concurrent run.
        if (newSeries !== null) {
          data.seriesId = newSeries.name ? await upsertSeries(tx, newSeries.name, userId) : null;
          data.seriesIndex = newSeries.index;
        }

        await tx.book.update({ where: { id: bookshelfBook.id }, data });
        if (newAuthor !== null) {
          await syncBookAuthors(
            tx,
            calibreBook.authors.map((a) => a.name),
            bookshelfBook.id,
            userId,
          );
        }
        if (newSeries !== null && oldSeriesId !== null && oldSeriesId !== data.seriesId) {
          await cleanupOrphanedSeries(tx, oldSeriesId);
        }
      });
    } catch (err) {
      errors.push(`Failed to update metadata for "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}
