import type { Book } from "@/generated/prisma/client";
import { type FinishedBook, getYearInTimezone, isFinishedBook } from "@/lib/reading";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

import { type AbandonedStat, buildAbandonedStat } from "./abandoned";
import { type BookLengthStat, buildBookLengthStat } from "./book-length";
import type { HighestRatedStat, RatedBookFields } from "./highest-rated";
import { buildHighestRatedStat } from "./highest-rated";
import { buildLongestStreakStat, type LongestStreakStat } from "./longest-streak";
import { buildTopAuthorsStat, type ReviewAuthor, type TopAuthorsStat } from "./top-authors";
import { type BusiestMonthStat, buildPagesReadStats, type PagesReadStat } from "./pages-read";

export type YearInReviewBook = Pick<Book, "id" | "status" | "pageCount" | "finishedAt" | "dnfAt"> &
  RatedBookFields & {
    /** Credited authors from `BookAuthor`, in credited order. */
    authors: ReviewAuthor[];
  };

/** The fields that decide whether, and in which year, a book is a Finished Book. */
export type EligibilityBook = Pick<Book, "status" | "pageCount" | "finishedAt">;

export interface YearInReviewSettings {
  timezone: string;
  readingThreshold: number;
}

export interface YearInReviewInput {
  year: number;
  now: Date;
  books: YearInReviewBook[];
  /** The year's reading goal, or null when the year has no goal row. */
  goal: number | null;
  settings: YearInReviewSettings;
  /**
   * All of the reader's logged progress, not only the year's: earlier entries are the baseline for
   * the pages read on each day of the year, and a book read across two years needs its earlier entries.
   */
  progress: ReadingProgressWithBook[];
  /** The reader's minimum-pages-for-streak setting: a day with fewer pages read doesn't extend a streak. */
  minimumPagesForStreak: number;
}

export interface GoalResult {
  target: number;
  met: boolean;
}

export interface BooksFinishedStat {
  count: number;
  /** Absent when the year has no goal row. */
  goal?: GoalResult;
}

/**
 * Every stat of a Year in Review, one key per slide. A stat that lacks data is left out,
 * and the Story skips its slide.
 */
export interface YearInReviewStats {
  booksFinished: BooksFinishedStat;
  pagesRead: PagesReadStat;
  /** Absent when nothing was read in the year. */
  busiestMonth?: BusiestMonthStat;
  /** Absent when there are no Finished Books. */
  bookLength?: BookLengthStat;
  /** Absent when no author has more than one Finished Book. */
  topAuthors?: TopAuthorsStat;
  /** Absent when no Finished Book is rated. */
  highestRated?: HighestRatedStat;
  /** Absent when the year has no qualifying reading day. */
  longestStreak?: LongestStreakStat;
  /** Always present: zero is celebrated rather than skipped. */
  abandoned: AbandonedStat;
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
const getFinishedYear = (book: EligibilityBook, settings: YearInReviewSettings): number | null =>
  isFinishedBook(book, settings.readingThreshold) ? getYearInTimezone(book.finishedAt, settings.timezone) : null;

const getFinishedBooksInYear = ({ books, year, settings }: YearInReviewInput): FinishedReviewBook[] =>
  books.filter((book): book is FinishedReviewBook => getFinishedYear(book, settings) === year);

const buildBooksFinishedStat = (finishedBooks: FinishedReviewBook[], goal: number | null): BooksFinishedStat => {
  const count = finishedBooks.length;
  return goal == null ? { count } : { count, goal: { target: goal, met: count >= goal } };
};

/**
 * Builds the Year in Review for one year from plain data (no I/O).
 * Each stat has its own builder; add new stats to `stats` here.
 */
export const buildYearInReview = (input: YearInReviewInput): YearInReviewResult => {
  const finishedBooks = getFinishedBooksInYear(input);
  if (finishedBooks.length < MINIMUM_FINISHED_BOOKS) return { eligible: false };
  const bookLength = buildBookLengthStat(finishedBooks);
  const topAuthors = buildTopAuthorsStat(finishedBooks);

  const longestStreak = buildLongestStreakStat(input);

  return {
    eligible: true,
    review: {
      year: input.year,
      isInProgress: getYearInTimezone(input.now, input.settings.timezone) === input.year,
      stats: {
        booksFinished: buildBooksFinishedStat(finishedBooks, input.goal),
        ...buildPagesReadStats({
          year: input.year,
          timezone: input.settings.timezone,
          books: input.books,
          progress: input.progress,
        }),
        ...(bookLength && { bookLength }),
        ...(topAuthors && { topAuthors }),
        highestRated: buildHighestRatedStat(finishedBooks),
        ...(longestStreak && { longestStreak }),
        abandoned: buildAbandonedStat(input.books, input.year, input.settings.timezone),
      },
    },
  };
};

/** Years that have a Year in Review, most recent first. */
export const listEligibleYears = (books: EligibilityBook[], settings: YearInReviewSettings): number[] => {
  const countsByYear = new Map<number, number>();

  books.forEach((book) => {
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
