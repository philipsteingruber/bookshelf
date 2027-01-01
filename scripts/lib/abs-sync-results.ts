import type { ReadStatus } from "@/generated/prisma/enums";

import { buildCompositeKey, stripSubtitle } from "./normalizer";
import { deriveAbsStatus, shouldLogProgress, shouldUpdateStatus } from "./sync-utils";
import type { AbsBookSync } from "./abs-sync-reader";

export interface BookshelfBookForAbs {
  id: number;
  title: string;
  author: string;
  status: ReadStatus;
  progress: number;
  startedAt: Date | null;
  finishedAt: Date | null;
  // The date of the book's latest Abandonment entry (ADR 0006), null if it was never abandoned.
  abandonedAt: Date | null;
  resetAt: Date | null;
  // Date of the book's latest Restart entry (ADR 0006): an override like abandonedAt and resetAt.
  restartedAt: Date | null;
  // The position ABS reported at the last sync, null if none has been stored.
  absProgress: number | null;
  isbn: string | null;
}

export interface AbsStatusUpdate {
  absBook: AbsBookSync;
  bookshelfBook: BookshelfBookForAbs;
  newStatus: ReadStatus | null;
  newStartedAt: Date | null;
  newFinishedAt: Date | null;
}

export interface AbsProgressUpdate {
  absBook: AbsBookSync;
  bookshelfBook: BookshelfBookForAbs;
  newProgress: number;
}

export interface AbsProgressSkip {
  absBook: AbsBookSync;
  bookshelfBook: BookshelfBookForAbs;
}

// A position that differs from the one stored at the last sync. It is stored even when the sync ignores it, so a
// later timestamp change can't make it pass for new listening.
export interface AbsPositionUpdate {
  bookshelfBook: BookshelfBookForAbs;
  newAbsProgress: number;
}

export interface AbsSyncResults {
  statusUpdates: AbsStatusUpdate[];
  progressUpdates: AbsProgressUpdate[];
  positionUpdates: AbsPositionUpdate[];
  progressSkips: AbsProgressSkip[];
  notInBookshelf: AbsBookSync[];
}

export function computeAbsResults(absBooks: AbsBookSync[], bookshelfBooks: BookshelfBookForAbs[]): AbsSyncResults {
  const bookshelfByIsbn = new Map<string, BookshelfBookForAbs>();
  const bookshelfByKey = new Map<string, BookshelfBookForAbs>();
  for (const b of bookshelfBooks) {
    if (b.isbn) bookshelfByIsbn.set(b.isbn, b);
    // ABS never supplies series data, so the key never includes it. Register
    // both the full title and a subtitle-stripped variant, since ABS and
    // Bookshelf titles often come from different metadata sources that
    // disagree on whether to include a subtitle.
    bookshelfByKey.set(buildCompositeKey(b.title, b.author, null, null), b);
    const stripped = stripSubtitle(b.title);
    if (stripped !== b.title) {
      bookshelfByKey.set(buildCompositeKey(stripped, b.author, null, null), b);
    }
  }

  const results: AbsSyncResults = {
    statusUpdates: [],
    progressUpdates: [],
    positionUpdates: [],
    progressSkips: [],
    notInBookshelf: [],
  };

  for (const absBook of absBooks) {
    const strippedAbsTitle = stripSubtitle(absBook.title);
    const bookshelfBook =
      (absBook.isbn ? bookshelfByIsbn.get(absBook.isbn) : undefined) ??
      bookshelfByKey.get(buildCompositeKey(absBook.title, absBook.author, null, null)) ??
      (strippedAbsTitle !== absBook.title
        ? bookshelfByKey.get(buildCompositeKey(strippedAbsTitle, absBook.author, null, null))
        : undefined);

    if (!bookshelfBook) {
      results.notInBookshelf.push(absBook);
      continue;
    }

    const derived = deriveAbsStatus(absBook.progressPercent, absBook.isFinished);

    // ABS bumps lastUpdate on saves that don't move the position (hiding a book
    // from Continue Listening, for one). For an unmoved position it doesn't say
    // when the reader got there, so that time is unknown and no override is beaten.
    const hasMoved = absBook.progressPercent !== bookshelfBook.absProgress;
    const source = {
      progress: absBook.progressPercent,
      updatedAt: hasMoved ? absBook.progressUpdatedAt : null,
    };
    if (hasMoved) {
      results.positionUpdates.push({ bookshelfBook, newAbsProgress: absBook.progressPercent });
    }
    const newStatus = shouldUpdateStatus(bookshelfBook, derived, source) ? derived : null;
    const effectiveStatus = newStatus ?? bookshelfBook.status;

    const newStartedAt = bookshelfBook.startedAt === null && absBook.startedAt !== null ? absBook.startedAt : null;

    const newFinishedAt =
      bookshelfBook.finishedAt === null && effectiveStatus === "READ" ? (absBook.finishedAt ?? new Date()) : null;

    if (newStatus !== null || newStartedAt !== null || newFinishedAt !== null) {
      results.statusUpdates.push({ absBook, bookshelfBook, newStatus, newStartedAt, newFinishedAt });
    }

    if (shouldLogProgress(source, bookshelfBook)) {
      results.progressUpdates.push({
        absBook,
        bookshelfBook,
        newProgress: absBook.progressPercent,
      });
    } else if (absBook.progressPercent > 0 && bookshelfBook.progress < 100) {
      results.progressSkips.push({ absBook, bookshelfBook });
    }
  }

  return results;
}
