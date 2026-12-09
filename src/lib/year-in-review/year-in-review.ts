import type { Book } from "@/generated/prisma/client";
import { type FinishedBook, getYearInTimezone, isFinishedBook } from "@/lib/reading";

import type { HighestRatedStat, RatedBookFields } from "./highest-rated";
import { buildHighestRatedStat } from "./highest-rated";
import type { BusiestMonthStat, PagesReadProgress, PagesReadStat } from "./pages-read";
import { buildPagesReadStats } from "./pages-read";

export type YearInReviewBook = Pick<Book, "id" | "status" | "pageCount" | "finishedAt"> & RatedBookFields;

export type YearInReviewProgress = PagesReadProgress;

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
  /** All of the user's reading-progress entries, across every year (cross-year books need the earlier ones). */
  progress: YearInReviewProgress[];
  /** The year's reading goal, or null when the year has no goal row. */
  goal: number | null;
  settings: YearInReviewSettings;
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
  /** Absent when no Finished Book is rated. */
  highestRated?: HighestRatedStat;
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
        highestRated: buildHighestRatedStat(finishedBooks),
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
