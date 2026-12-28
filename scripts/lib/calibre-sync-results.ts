import type { ReadingProgressKind, ReadStatus } from "@/generated/prisma/enums";
import type { ReadingProgressUncheckedCreateInput } from "@/generated/prisma/models/ReadingProgress";
import type { SteamLevel } from "@/lib/book/steam-level";
import { type AbandonedBook, abandonmentEntry, isAbandonment } from "@/lib/reading/abandonment";

import { toGenreNames } from "./genre-allowlist";
import { buildCompositeKey } from "./normalizer";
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

export interface MetadataUpdate {
  calibreBook: CalibreBookSync;
  bookshelfBook: BookshelfBook;
  newTitle: string | null;
  newAuthor: string | null;
  newIsbn: string | null;
  newPublishedYear: number | null;
  newSummary: string | null;
  // Set when the row matched by ISBN or composite key and has no Calibre id
  // yet, or its stored id no longer exists in Calibre (re-imported book).
  newCalibreId: number | null;
  // Wrapped rather than two bare `T | null` fields like the others above,
  // because null is a legitimate Calibre value here (no series) and needs to
  // stay distinguishable from "no change" — see docs/kb/bookshelf.md's
  // 2026-08-26 entry (series/seriesIndex were never refreshed on an
  // already-matched book, only set at CREATE time).
  newSeries: { name: string | null; index: number | null } | null;
  // Wrapped for the same reason: a null level clears the stored one.
  newSteamLevel: { level: SteamLevel | null } | null;
}

// Book ids whose current series number must be cleared before any series write.
// `Book` is unique on (seriesId, seriesIndex) and the sync writes one book at a
// time, so when a series is renumbered a book moving to #N collides with a book
// still holding #N. Postgres treats nulls as distinct, so clearing every moving
// book's number first lets the per-book writes land in any order.
export function bookIdsToClearSeriesIndex(metadataUpdates: MetadataUpdate[]): number[] {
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

export function computeResults(calibreBooks: CalibreBookSync[], bookshelfBooks: BookshelfBook[]): SyncResults {
  const bookshelfByCalibreId = new Map<number, BookshelfBook>();
  const bookshelfByIsbn = new Map<string, BookshelfBook>();
  const bookshelfByKey = new Map<string, BookshelfBook>();
  for (const b of bookshelfBooks) {
    if (b.calibreId !== null) bookshelfByCalibreId.set(b.calibreId, b);
    if (b.isbn) bookshelfByIsbn.set(b.isbn, b);
    bookshelfByKey.set(buildCompositeKey(b.title, b.author, b.series?.name ?? null, b.seriesIndex), b);
  }

  const liveCalibreIds = new Set(calibreBooks.map((c) => c.calibreId));
  const matchedIds = new Set<number>();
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
    // Calibre id first: it survives title/author/series/ISBN edits, which the
    // other two keys don't (docs/kb/bookshelf-troubleshooting.md, 2026-10-20).
    const bookshelfBook =
      bookshelfByCalibreId.get(calibreBook.calibreId) ??
      (calibreBook.isbn ? bookshelfByIsbn.get(calibreBook.isbn) : undefined) ??
      bookshelfByKey.get(
        buildCompositeKey(calibreBook.title, calibreBook.author, calibreBook.seriesName, calibreBook.seriesIndex),
      );

    if (!bookshelfBook) {
      results.toCreate.push(calibreBook);
      continue;
    }

    matchedIds.add(bookshelfBook.id);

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

    const newTitle = calibreBook.title !== bookshelfBook.title ? calibreBook.title : null;
    const newAuthor = calibreBook.author !== bookshelfBook.author ? calibreBook.author : null;
    const newIsbn = bookshelfBook.isbn === null && calibreBook.isbn !== null ? calibreBook.isbn : null;
    const newPublishedYear =
      bookshelfBook.publishedYear === null && calibreBook.publishedYear !== null ? calibreBook.publishedYear : null;
    const newSummary =
      calibreBook.summary !== null && bookshelfBook.summary !== calibreBook.summary ? calibreBook.summary : null;
    // A stored id that still exists in Calibre is left alone: two Calibre
    // copies of one book would otherwise swap it back and forth every run.
    const newCalibreId =
      bookshelfBook.calibreId !== calibreBook.calibreId &&
      (bookshelfBook.calibreId === null || !liveCalibreIds.has(bookshelfBook.calibreId))
        ? calibreBook.calibreId
        : null;

    const currentSeriesName = bookshelfBook.series?.name ?? null;
    const seriesChanged =
      calibreBook.seriesName !== currentSeriesName || calibreBook.seriesIndex !== bookshelfBook.seriesIndex;
    const newSeries = seriesChanged ? { name: calibreBook.seriesName, index: calibreBook.seriesIndex } : null;

    const newSteamLevel =
      calibreBook.steamLevel !== bookshelfBook.steamLevel ? { level: calibreBook.steamLevel } : null;

    if (
      newTitle !== null ||
      newAuthor !== null ||
      newIsbn !== null ||
      newPublishedYear !== null ||
      newSummary !== null ||
      newCalibreId !== null ||
      newSeries !== null ||
      newSteamLevel !== null
    ) {
      results.metadataUpdates.push({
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
      });
    }

    // Bookshelf wins: it's the source of truth for ratings now (reviewed via
    // review-ratings.ts). Calibre only seeds a rating when Bookshelf has none
    // yet — it can never overwrite a rating already set in Bookshelf.
    if (calibreBook.rating !== null && bookshelfBook.rating === null) {
      const calibreStars = calibreBook.rating / 2;
      results.ratingUpdates.push({ calibreBook, bookshelfBook, newRating: calibreStars });
    }

    const newGenres = toGenreNames(calibreBook.tags);
    const currentGenres = new Set(bookshelfBook.genres);
    const genresChanged =
      newGenres.length !== currentGenres.size || newGenres.some((genre) => !currentGenres.has(genre));
    if (genresChanged) {
      results.genreUpdates.push({ calibreBook, bookshelfBook, newGenres });
    }
  }

  for (const b of bookshelfBooks) {
    if (!matchedIds.has(b.id)) results.notInCalibre.push(b);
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
