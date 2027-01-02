import type { ReadStatus } from "@/generated/prisma/enums";

import { buildCompositeKey, stripSubtitle } from "./normalizer";
import {
  deriveAbsStatus,
  postdatesLatestOverride,
  shouldLogProgress,
  shouldUpdateStatus,
  type SourceSignal,
  type SyncOverrides,
} from "./sync-utils";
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

interface SyncedPosition {
  absBook: AbsBookSync;
  source: SourceSignal;
}

// The positions newer than the reader's latest override, so an old position left from before a Restart doesn't hide new
// reading in the other format. All of them when every one is older.
function currentPositions(positions: SyncedPosition[], overrides: SyncOverrides): SyncedPosition[] {
  const current = positions.filter(({ source }) => postdatesLatestOverride(source, overrides));
  return current.length > 0 ? current : positions;
}

// Finished beats unfinished, since an audiobook can be finished a little before its end. Then the furthest along wins.
function furthestPosition(positions: SyncedPosition[]): SyncedPosition {
  return positions.reduce((a, b) => {
    if (a.absBook.isFinished !== b.absBook.isFinished) return a.absBook.isFinished ? a : b;
    return b.absBook.progressPercent > a.absBook.progressPercent ? b : a;
  });
}

function earliestStart(positions: SyncedPosition[]): Date | null {
  const starts = positions.flatMap(({ absBook }) => (absBook.startedAt ? [absBook.startedAt.getTime()] : []));
  return starts.length > 0 ? new Date(Math.min(...starts)) : null;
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

  // A book can have several positions: its audiobook's and its ebook's, on one ABS item or on two.
  const positionsByBook = new Map<BookshelfBookForAbs, SyncedPosition[]>();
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

    // ABS bumps lastUpdate on saves that don't move the position (hiding a book
    // from Continue Listening, for one). For an unmoved position it doesn't say
    // when the reader got there, so that time is unknown and no override is beaten.
    // An ebook's time is when Hylla received the position, which no other save moves.
    const isAudiobook = absBook.kind === "audiobook";
    const isUnmoved = isAudiobook && absBook.progressPercent === bookshelfBook.absProgress;
    if (isAudiobook && !isUnmoved) {
      results.positionUpdates.push({ bookshelfBook, newAbsProgress: absBook.progressPercent });
    }
    const source = { progress: absBook.progressPercent, updatedAt: isUnmoved ? null : absBook.progressUpdatedAt };
    positionsByBook.set(bookshelfBook, [...(positionsByBook.get(bookshelfBook) ?? []), { absBook, source }]);
  }

  for (const [bookshelfBook, allPositions] of positionsByBook) {
    const positions = currentPositions(allPositions, bookshelfBook);
    const { absBook, source } = furthestPosition(positions);
    const derived = deriveAbsStatus(absBook.progressPercent, absBook.isFinished);
    const newStatus = shouldUpdateStatus(bookshelfBook, derived, source) ? derived : null;
    const effectiveStatus = newStatus ?? bookshelfBook.status;

    const newStartedAt = bookshelfBook.startedAt === null ? earliestStart(positions) : null;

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
