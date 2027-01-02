import type { ReadingProgressKind, ReadStatus } from "@/generated/prisma/enums";
import type { ReadingProgressUncheckedCreateInput } from "@/generated/prisma/models/ReadingProgress";
import type { SteamLevel } from "@/lib/book/steam-level";
import { type AbandonedBook, abandonmentEntry, isAbandonment } from "@/lib/reading/abandonment";

import { createBookMatcher } from "./book-match";
import { buildCompositeKey } from "./normalizer";
import { changedGenres, detailsChanges, type DetailsChanges } from "./sync-details";
import { deriveStatus, shouldLogProgress, shouldUpdateStatus } from "./sync-utils";
import type { CalibreBookSync } from "./calibre-sync-reader";

export interface BookshelfBook {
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
  series: { id: string; name: string } | null;
  seriesIndex: number | null;
  isbn: string | null;
  calibreId: number | null;
  absItemId: string | null;
  publishedYear: number | null;
  summary: string | null;
  rating: number | null; // bookshelf scale: 1–5
  steamLevel: number | null;
  genres: string[]; // names of the Genres currently linked to the book
  // The book's reading-progress entries, all kinds: they decide whether it has a reading history.
  readingEntries: { kind: ReadingProgressKind; progress: number }[];
}

export interface BookUpdate {
  calibreBook: CalibreBookSync;
  bookshelfBook: BookshelfBook;
  newStatus: ReadStatus | null;
  newStartedAt: Date | null;
  newFinishedAt: Date | null;
  // True when the sync marks the book DNF: it gets an Abandonment entry dated to the sync run, carrying the book's
  // progress as written (ADR 0006).
  recordAbandonment: boolean;
}

/**
 * The reading-history entries a book the sync creates starts with, dated to the sync run. Imported progress
 * gets a progress entry, mirroring the web UI's log-progress action, so it counts toward page and streak
 * stats. A book Calibre marks DNF also gets its Abandonment entry, after that progress (ADR 0006).
 */
export function newBookHistory(
  book: AbandonedBook & { status: ReadStatus },
  syncedAt: Date,
): ReadingProgressUncheckedCreateInput[] {
  const history: ReadingProgressUncheckedCreateInput[] = [];
  if (book.progress > 0) {
    history.push({ bookId: book.id, userId: book.userId, progress: book.progress, createdAt: syncedAt });
  }
  if (book.status === "DNF") {
    history.push(abandonmentEntry(book, syncedAt));
  }
  return history;
}

export interface ProgressUpdate {
  calibreBook: CalibreBookSync;
  bookshelfBook: BookshelfBook;
  newProgress: number;
}

export interface ProgressSkip {
  calibreBook: CalibreBookSync;
  bookshelfBook: BookshelfBook;
}

export interface MetadataUpdate extends DetailsChanges {
  authorNames: string[];
  bookshelfBook: BookshelfBook;
  // Set when the row matched by ISBN or composite key and has no Calibre id
  // yet, or its stored id no longer exists in Calibre (re-imported book).
  newCalibreId: number | null;
  // Wrapped like newSeries: a null level clears the stored one.
  newSteamLevel: { level: SteamLevel | null } | null;
}

// Book ids whose current series number must be cleared before any series write.
// `Book` is unique on (seriesId, seriesIndex) and the sync writes one book at a
// time, so when a series is renumbered a book moving to #N collides with a book
// still holding #N. Postgres treats nulls as distinct, so clearing every moving
// book's number first lets the per-book writes land in any order.
export function bookIdsToClearSeriesIndex(
  metadataUpdates: { bookshelfBook: { id: number }; newSeries: DetailsChanges["newSeries"] }[],
): number[] {
  return metadataUpdates.filter((u) => u.newSeries !== null).map((u) => u.bookshelfBook.id);
}

export interface RatingUpdate {
  calibreBook: CalibreBookSync;
  bookshelfBook: BookshelfBook;
  newRating: number; // bookshelf scale: 0.5–5 in half stars (Calibre's 1–10 halved)
}

export interface GenreUpdate {
  calibreBook: CalibreBookSync;
  bookshelfBook: BookshelfBook;
  // The book's complete new set of Genre names; it replaces the current links.
  newGenres: string[];
}

export interface SyncResults {
  toCreate: CalibreBookSync[];
  bookUpdates: BookUpdate[];
  progressUpdates: ProgressUpdate[];
  progressSkips: ProgressSkip[];
  metadataUpdates: MetadataUpdate[];
  ratingUpdates: RatingUpdate[];
  genreUpdates: GenreUpdate[];
  notInCalibre: BookshelfBook[];
}

// The stored book of each Calibre book that has one.
function matchBooks(
  calibreBooks: CalibreBookSync[],
  bookshelfBooks: BookshelfBook[],
): Map<CalibreBookSync, BookshelfBook> {
  const bookshelfByCalibreId = new Map<number, BookshelfBook>();
  const bookshelfByIsbn = new Map<string, BookshelfBook>();
  const bookshelfByKey = new Map<string, BookshelfBook>();
  for (const b of bookshelfBooks) {
    if (b.calibreId !== null) bookshelfByCalibreId.set(b.calibreId, b);
    if (b.isbn) bookshelfByIsbn.set(b.isbn, b);
    bookshelfByKey.set(buildCompositeKey(b.title, b.author, b.series?.name ?? null, b.seriesIndex), b);
  }

  const matches = new Map<CalibreBookSync, BookshelfBook>();
  for (const calibreBook of calibreBooks) {
    // Calibre id first: it survives title/author/series/ISBN edits, which the
    // other two keys don't (docs/kb/bookshelf-troubleshooting.md, 2026-10-20).
    const bookshelfBook =
      bookshelfByCalibreId.get(calibreBook.calibreId) ??
      (calibreBook.isbn ? bookshelfByIsbn.get(calibreBook.isbn) : undefined) ??
      bookshelfByKey.get(
        buildCompositeKey(calibreBook.title, calibreBook.author, calibreBook.seriesName, calibreBook.seriesIndex),
      );
    if (bookshelfBook) matches.set(calibreBook, bookshelfBook);
  }

  // The Audiobookshelf sync may have created the book first, often with another series or subtitle than Calibre's.
  const matched = new Set(matches.values());
  const findAbsBook = createBookMatcher(
    bookshelfBooks.filter((b) => b.calibreId === null && b.absItemId !== null && !matched.has(b)),
  );
  for (const calibreBook of calibreBooks) {
    if (matches.has(calibreBook)) continue;
    const match = findAbsBook(calibreBook);
    if (match === null || match === "ambiguous" || matched.has(match.book)) continue;
    matches.set(calibreBook, match.book);
    matched.add(match.book);
  }
  return matches;
}

export function computeResults(calibreBooks: CalibreBookSync[], bookshelfBooks: BookshelfBook[]): SyncResults {
  const matches = matchBooks(calibreBooks, bookshelfBooks);
  const matchedBooks = new Set(matches.values());
  const liveCalibreIds = new Set(calibreBooks.map((c) => c.calibreId));
  const results: SyncResults = {
    toCreate: [],
    bookUpdates: [],
    progressUpdates: [],
    progressSkips: [],
    metadataUpdates: [],
    ratingUpdates: [],
    genreUpdates: [],
    notInCalibre: [],
  };

  for (const calibreBook of calibreBooks) {
    const bookshelfBook = matches.get(calibreBook);
    if (!bookshelfBook) {
      results.toCreate.push(calibreBook);
      continue;
    }

    // Bookshelf owns DNF once a book has an Abandonment entry (ADR 0006): Calibre's flag is ignored from then
    // on, so it can neither abandon the book again nor record another Abandonment. Abandoning it again happens in
    // Bookshelf.
    const calibreDnf = calibreBook.dnf && bookshelfBook.abandonedAt === null;
    const derived = deriveStatus(calibreBook.readStatus, calibreBook.readPercent, calibreDnf, calibreBook.isReadNext);

    const source = { progress: calibreBook.readPercent, updatedAt: calibreBook.progressUpdatedAt };
    const newStatus = shouldUpdateStatus(bookshelfBook, derived, source) ? derived : null;
    const effectiveStatus = newStatus ?? bookshelfBook.status;

    const newStartedAt =
      bookshelfBook.startedAt === null && calibreBook.datestarted !== null ? calibreBook.datestarted : null;

    const newFinishedAt = bookshelfBook.finishedAt === null && effectiveStatus === "READ" ? new Date() : null;

    const loggedProgress = shouldLogProgress(source, bookshelfBook) ? source.progress : null;

    if (newStatus !== null || newStartedAt !== null || newFinishedAt !== null) {
      results.bookUpdates.push({
        calibreBook,
        bookshelfBook,
        newStatus,
        newStartedAt,
        newFinishedAt,
        recordAbandonment: isAbandonment(bookshelfBook.status, newStatus),
      });
    }

    if (loggedProgress !== null) {
      results.progressUpdates.push({
        calibreBook,
        bookshelfBook,
        newProgress: loggedProgress,
      });
    } else if (calibreBook.readPercent !== null && calibreBook.readPercent > 0 && bookshelfBook.progress < 100) {
      results.progressSkips.push({ calibreBook, bookshelfBook });
    }

    // A stored id that still exists in Calibre is left alone: two Calibre
    // copies of one book would otherwise swap it back and forth every run.
    const newCalibreId =
      bookshelfBook.calibreId !== calibreBook.calibreId &&
      (bookshelfBook.calibreId === null || !liveCalibreIds.has(bookshelfBook.calibreId))
        ? calibreBook.calibreId
        : null;

    const newSteamLevel =
      calibreBook.steamLevel !== bookshelfBook.steamLevel ? { level: calibreBook.steamLevel } : null;

    const changes = { ...detailsChanges(calibreBook, bookshelfBook), newCalibreId, newSteamLevel };
    if (Object.values(changes).some((change) => change !== null)) {
      const authorNames = calibreBook.authors.map((a) => a.name);
      results.metadataUpdates.push({ authorNames, bookshelfBook, ...changes });
    }

    // Bookshelf wins: it's the source of truth for ratings now (reviewed via
    // review-ratings.ts). Calibre only seeds a rating when Bookshelf has none
    // yet — it can never overwrite a rating already set in Bookshelf.
    if (calibreBook.rating !== null && bookshelfBook.rating === null) {
      const calibreStars = calibreBook.rating / 2;
      results.ratingUpdates.push({ calibreBook, bookshelfBook, newRating: calibreStars });
    }

    const newGenres = changedGenres(calibreBook.tags, bookshelfBook.genres);
    if (newGenres !== null) {
      results.genreUpdates.push({ calibreBook, bookshelfBook, newGenres });
    }
  }

  for (const b of bookshelfBooks) {
    if (!matchedBooks.has(b)) results.notInCalibre.push(b);
  }

  return results;
}

export interface Deletions {
  // Books whose Calibre book is gone and that were never read: deleted with --delete-missing --apply.
  deletable: BookshelfBook[];
  // Books whose Calibre book is gone but that have a reading history: reported, never deleted.
  blocked: BookshelfBook[];
}

// Whether a book in this status has been read: the statuses a never-read book can't be in.
const STATUS_SHOWS_READING = {
  TO_READ: false,
  READ_NEXT: false,
  DNF: false,
  READING: true,
  READ: true,
} as const satisfies Record<ReadStatus, boolean>;

// Whether an entry of this kind, at this progress, shows the book was read. An Abandonment at no progress doesn't:
// a book marked DNF before it was started was never read.
const ENTRY_SHOWS_READING = {
  PROGRESS: () => true,
  RESTART: () => true,
  ABANDONMENT: (progress: number) => progress > 0,
} as const satisfies Record<ReadingProgressKind, (progress: number) => boolean>;

function hasReadingHistory(book: BookshelfBook): boolean {
  return (
    STATUS_SHOWS_READING[book.status] ||
    book.progress > 0 ||
    book.rating !== null ||
    book.startedAt !== null ||
    book.finishedAt !== null ||
    book.readingEntries.some((entry) => ENTRY_SHOWS_READING[entry.kind](entry.progress))
  );
}

/**
 * The books the sync may delete: those it couldn't match whose Calibre id no Calibre book has any more, split by
 * whether they have a reading history. `calibreIds` holds every id read from Calibre, sync exclusions included, since
 * an excluded book is still in Calibre. Returns null when Calibre returned no books: an empty read deletes nothing.
 */
export function findDeletions(notInCalibre: BookshelfBook[], calibreIds: ReadonlySet<number>): Deletions | null {
  if (calibreIds.size === 0) return null;
  const deletions: Deletions = { deletable: [], blocked: [] };
  for (const book of notInCalibre) {
    if (book.calibreId === null || calibreIds.has(book.calibreId)) continue;
    (hasReadingHistory(book) ? deletions.blocked : deletions.deletable).push(book);
  }
  return deletions;
}
