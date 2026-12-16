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
  dnfAt: Date | null;
  resetAt: Date | null;
  // Date of the book's latest Restart entry (ADR 0006): an override like dnfAt and resetAt.
  restartedAt: Date | null;
  isbn: string | null;
}

export interface AbsStatusUpdate {
  absBook: AbsBookSync;
  bookshelfBook: BookshelfBookForAbs;
  newStatus: ReadStatus | null;
  newStartedAt: Date | null;
  newFinishedAt: Date | null;
  // True when the sync moves a book out of DNF (DNF-resume): dnfAt only exists while DNF (ADR 0001).
  clearDnfAt: boolean;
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

export interface AbsSyncResults {
  statusUpdates: AbsStatusUpdate[];
  progressUpdates: AbsProgressUpdate[];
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

    const newStatus = shouldUpdateStatus(
      bookshelfBook.status,
      derived,
      bookshelfBook.dnfAt,
      bookshelfBook.resetAt,
      absBook.progressUpdatedAt,
      absBook.progressPercent,
      bookshelfBook.progress,
      bookshelfBook.restartedAt,
    )
      ? derived
      : null;
    const effectiveStatus = newStatus ?? bookshelfBook.status;

    const newStartedAt = bookshelfBook.startedAt === null && absBook.startedAt !== null ? absBook.startedAt : null;

    const newFinishedAt =
      bookshelfBook.finishedAt === null && effectiveStatus === "READ" ? (absBook.finishedAt ?? new Date()) : null;

    const clearDnfAt = bookshelfBook.status === "DNF" && newStatus !== null && newStatus !== "DNF";

    if (newStatus !== null || newStartedAt !== null || newFinishedAt !== null) {
      results.statusUpdates.push({ absBook, bookshelfBook, newStatus, newStartedAt, newFinishedAt, clearDnfAt });
    }

    if (
      shouldLogProgress(
        absBook.progressPercent,
        bookshelfBook.progress,
        bookshelfBook.dnfAt,
        bookshelfBook.resetAt,
        absBook.progressUpdatedAt,
        bookshelfBook.restartedAt,
      )
    ) {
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
