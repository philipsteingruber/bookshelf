import type { Book } from "@/generated/prisma/client";
import { isBookPrivate, PRIVACY_GENRES_INCLUDE, type PrivacyInput } from "@/lib/book/privacy";
import { type FinishedBook, getYearInTimezone, isFinishedBook } from "@/lib/reading";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

import type { StatInput, YearInReviewSettings } from "./stat-module";
import { buildStats, type YearInReviewBook, type YearInReviewStats } from "./stats";

/**
 * The book fields that decide whether a book is private (ADR 0003). The builder reads them to drop
 * Private Books before any stat runs, so no stat module selects them.
 */
export const reviewPrivacySelect = { privacyMode: true, ...PRIVACY_GENRES_INCLUDE } as const;

/** The fields that decide whether, and in which year, a book is a Finished Book. */
type FinishedYearBook = Pick<Book, "status" | "pageCount" | "finishedAt">;

/** The fields that decide whether, and in which year, a book counts toward a Year in Review. */
export type EligibilityBook = FinishedYearBook & PrivacyInput;

/** A book as the loader hands it to the builder: every field any stat reads, plus its privacy. */
export type YearInReviewInputBook = YearInReviewBook & PrivacyInput;

/** A progress entry as the loader hands it to the builder: its book carries its privacy. */
export type YearInReviewInputProgress = ReadingProgressWithBook & { book: PrivacyInput };

/**
 * Everything `buildYearInReview` needs: the stats' shared input, before Private Books are dropped
 * and the year's Finished Books are picked.
 */
export interface YearInReviewInput extends Omit<StatInput<YearInReviewBook>, "finishedBooks" | "books" | "progress"> {
  now: Date;
  /** All of the reader's books, Private Books included. */
  books: YearInReviewInputBook[];
  /** All of the reader's logged progress, including progress on Private Books. */
  progress: YearInReviewInputProgress[];
}

export interface YearInReview {
  year: number;
  /** True while the year is still running in the reader's timezone (shown as "so far"). */
  isInProgress: boolean;
  stats: YearInReviewStats;
}

export type YearInReviewResult = { eligible: false } | { eligible: true; review: YearInReview };

/** The fewest Finished Books a year needs to have a Year in Review. */
export const MINIMUM_FINISHED_BOOKS = 5;

type FinishedReviewBook = FinishedBook<YearInReviewBook>;

/** The year a book counts as a Finished Book in, or null when it is not one. */
const getFinishedYear = (book: FinishedYearBook, settings: YearInReviewSettings): number | null =>
  isFinishedBook(book, settings.readingThreshold) ? getYearInTimezone(book.finishedAt, settings.timezone) : null;

const getFinishedBooksInYear = ({
  books,
  year,
  settings,
}: Pick<StatInput<YearInReviewBook>, "books" | "year" | "settings">): FinishedReviewBook[] =>
  books.filter((book): book is FinishedReviewBook => getFinishedYear(book, settings) === year);

/**
 * Builds the Year in Review for one year from plain data (no I/O). Each stat is its own module,
 * combined from the list in `stats.ts`: add new stats there, not here.
 */
export const buildYearInReview = ({ now, books, progress, ...rest }: YearInReviewInput): YearInReviewResult => {
  // Private Books contribute nothing to a Year in Review (ADR 0003): drop them and their progress before any stat runs
  const input = {
    ...rest,
    books: books.filter((book) => !isBookPrivate(book)),
    progress: progress.filter((entry) => !isBookPrivate(entry.book)),
  };
  const finishedBooks = getFinishedBooksInYear(input);
  if (finishedBooks.length < MINIMUM_FINISHED_BOOKS) return { eligible: false };

  return {
    eligible: true,
    review: {
      year: input.year,
      isInProgress: getYearInTimezone(now, input.settings.timezone) === input.year,
      stats: buildStats({ ...input, finishedBooks }),
    },
  };
};

/** Years that have a Year in Review, most recent first. Private Books count toward no year. */
export const listEligibleYears = (books: EligibilityBook[], settings: YearInReviewSettings): number[] => {
  const countsByYear = new Map<number, number>();

  books.forEach((book) => {
    if (isBookPrivate(book)) return;
    const year = getFinishedYear(book, settings);
    if (year == null) return;
    countsByYear.set(year, (countsByYear.get(year) ?? 0) + 1);
  });

  return Array.from(countsByYear)
    .filter(([, count]) => count >= MINIMUM_FINISHED_BOOKS)
    .map(([year]) => year)
    .sort((a, b) => b - a);
};

/** Parses the year route segment; null means there can be no review for it (shown as not found). */
export const parseReviewYear = (segment: string): number | null => {
  if (!/^\d{4}$/.test(segment)) return null;
  const year = parseInt(segment, 10);
  return year >= 1 ? year : null;
};
