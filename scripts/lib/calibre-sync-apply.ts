import type { PrismaClient } from "@/generated/prisma/client";
import {
  cleanupOrphanedSeries,
  computeAuthorFields,
  createTitleSort,
  syncBookAuthors,
  syncBookGenres,
  upsertSeries,
} from "@/lib/book";

import { extractErrorMessage } from "./calibre-constants";
import type { CalibreBookSync } from "./calibre-sync-reader";
import { bookIdsToClearSeriesIndex, newBookHistory, type MetadataUpdate } from "./calibre-sync-results";
import { toGenreNames } from "./genre-allowlist";
import { deriveStatus } from "./sync-utils";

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

// Creates the books Calibre has and Bookshelf doesn't. Takes the client as a
// parameter so database tests can run it against an in-process Postgres; the
// cover upload is injected (the script passes the Vercel Blob one, tests a
// stub). Each book is its own transaction, so a failing book leaves nothing
// behind and the rest still apply. Returns one error string per failed book.
export async function applyCreates(
  db: PrismaClient,
  toCreate: CalibreBookSync[],
  userId: string,
  pageCountMap: Map<number, number>,
  syncedAt: Date,
  uploadCover: (coverPath: string | null) => Promise<string | null>,
): Promise<string[]> {
  const errors: string[] = [];
  for (const b of toCreate) {
    try {
      const coverUrl = await uploadCover(b.coverPath);
      const seriesId = b.seriesName ? await upsertSeries(db, b.seriesName, userId) : null;
      const derived = deriveStatus(b.readStatus, b.readPercent, b.dnf, b.isReadNext);
      const initialProgress = b.readPercent ?? 0;

      const authorNames = b.authors.map((a) => a.name);
      const { author, authorSort } = computeAuthorFields(authorNames);

      await db.$transaction(async (tx) => {
        const created = await tx.book.create({
          data: {
            title: b.title,
            titleSort: createTitleSort(b.title),
            author,
            authorSort,
            seriesId,
            seriesIndex: b.seriesIndex,
            isbn: b.isbn,
            calibreId: b.calibreId,
            publishedYear: b.publishedYear,
            summary: b.summary,
            coverUrl,
            pageCount: pageCountMap.get(b.calibreId) ?? null,
            status: derived,
            progress: initialProgress,
            startedAt: b.datestarted,
            finishedAt: derived === "READ" ? new Date() : null,
            rating: b.rating !== null ? b.rating / 2 : null,
            userId,
          },
        });

        await syncBookAuthors(tx, authorNames, created.id, userId);
        await syncBookGenres(tx, toGenreNames(b.tags), created.id, userId);

        // Without a progress entry an imported in-progress/finished book would be
        // invisible to the ReadingProgress-derived stats; a DNF one also gets its
        // Abandonment entry. Created one by one to keep their order.
        for (const entry of newBookHistory(
          { id: created.id, userId, status: derived, progress: initialProgress },
          syncedAt,
        )) {
          await tx.readingProgress.create({ data: entry });
        }
      });
    } catch (err) {
      const prismaErr = err as { code?: string; meta?: { target?: string | string[] } };
      const target = prismaErr.meta?.target;
      const targetStr = Array.isArray(target) ? target.join(",") : (target ?? "");
      const isSeriesConflict =
        prismaErr.code === "P2002" && targetStr.includes("seriesId") && targetStr.includes("seriesIndex");

      errors.push(
        isSeriesConflict
          ? `Series conflict: "${b.title}" — another book in "${b.seriesName}" already has index ${b.seriesIndex}. Fix the series index in Calibre and rerun.`
          : `Failed to create "${b.title}": ${extractErrorMessage(err)}`,
      );
    }
  }
  return errors;
}
