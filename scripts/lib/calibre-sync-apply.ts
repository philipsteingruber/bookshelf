import type { PrismaClient } from "@/generated/prisma/client";
import type { ReadStatus } from "@/generated/prisma/enums";
import {
  cleanupOrphanedSeries,
  computeAuthorFields,
  createTitleSort,
  deleteBookWithCleanup,
  syncBookAuthors,
  syncBookGenres,
  upsertSeries,
} from "@/lib/book";
import { abandonmentEntry } from "@/lib/reading/abandonment";

import { extractErrorMessage } from "./calibre-constants";
import type { CalibreBookSync } from "./calibre-sync-reader";
import {
  bookIdsToClearSeriesIndex,
  newBookHistory,
  type BookshelfBook,
  type BookUpdate,
  type GenreUpdate,
  type MetadataUpdate,
  type RatingUpdate,
} from "./calibre-sync-results";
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
    newSteamLevel,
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
        steamLevel?: number | null;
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
      if (newSteamLevel !== null) data.steamLevel = newSteamLevel.level;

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

type UniqueViolationMeta = {
  driverAdapterError?: { cause?: { constraint?: { fields?: string[] } } };
};

// Column names of a unique-constraint violation (P2002), or null for any other
// error. Under @prisma/adapter-pg the fields sit in meta.driverAdapterError and
// come quoted.
function uniqueViolationFields(err: unknown): string[] | null {
  const { code, meta } = err as { code?: string; meta?: UniqueViolationMeta };
  if (code !== "P2002") return null;
  const fields = meta?.driverAdapterError?.cause?.constraint?.fields ?? [];
  return fields.map((f) => f.replace(/"/g, ""));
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
            steamLevel: b.steamLevel,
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
      const fields = uniqueViolationFields(err);
      const isSeriesConflict = fields !== null && fields.includes("seriesId") && fields.includes("seriesIndex");

      errors.push(
        isSeriesConflict
          ? `Series conflict: "${b.title}" — another book in "${b.seriesName}" already has index ${b.seriesIndex}. Fix the series index in Calibre and rerun.`
          : `Failed to create "${b.title}": ${extractErrorMessage(err)}`,
      );
    }
  }
  return errors;
}

export async function applyBookUpdates(
  db: PrismaClient,
  bookUpdates: BookUpdate[],
  userId: string,
  abandonedAt: Date,
): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newStatus, newStartedAt, newFinishedAt, recordAbandonment } of bookUpdates) {
    try {
      const data: { status?: ReadStatus; startedAt?: Date; finishedAt?: Date } = {};
      if (newStatus !== null) data.status = newStatus;
      if (newStartedAt !== null) data.startedAt = newStartedAt;
      if (newFinishedAt !== null) data.finishedAt = newFinishedAt;

      // Leaving DNF never deletes the book's Abandonment entries (ADR 0006); only marking it DNF adds one, carrying
      // the book's progress as written.
      await db.$transaction(async (tx) => {
        const updated = await tx.book.update({ where: { id: bookshelfBook.id }, data });
        if (recordAbandonment) {
          await tx.readingProgress.create({
            data: abandonmentEntry({ id: updated.id, userId, progress: updated.progress }, abandonedAt),
          });
        }
      });
    } catch (err) {
      errors.push(`Failed to update "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}

export async function applyRatingUpdates(db: PrismaClient, ratingUpdates: RatingUpdate[]): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newRating } of ratingUpdates) {
    try {
      await db.book.update({ where: { id: bookshelfBook.id }, data: { rating: newRating } });
    } catch (err) {
      errors.push(`Failed to update rating for "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}

// Deletes the books whose Calibre book is gone and that were never read, the way the web UI deletes a book.
export async function applyDeletions(db: PrismaClient, books: BookshelfBook[]): Promise<string[]> {
  const errors: string[] = [];
  for (const book of books) {
    try {
      const cover = await deleteBookWithCleanup(db, book.id);
      if (cover?.error) {
        // Best-effort, as in the web UI: the book is gone, only its cover blob is left behind.
        console.warn(`  ⚠ Could not delete the cover of "${book.title}": ${extractErrorMessage(cover.error)}`);
      }
    } catch (err) {
      errors.push(`Failed to delete "${book.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}

// Replaces Genre links only; privacyMode is never touched by the sync (ADR 0003).
export async function applyGenreUpdates(
  db: PrismaClient,
  genreUpdates: GenreUpdate[],
  userId: string,
): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newGenres } of genreUpdates) {
    try {
      await db.$transaction(async (tx) => {
        await syncBookGenres(tx, newGenres, bookshelfBook.id, userId);
      });
    } catch (err) {
      errors.push(`Failed to update genres for "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}
