import type { Book } from "@/generated/prisma/client";
import { getYearInTimezone } from "@/lib/reading/reading-stats-utils";

export type YearInReviewBook = Pick<Book, "id" | "status" | "pageCount" | "finishedAt">;

export interface YearInReviewSettings {
  timezone: string;
  readingThreshold: number;
}

export interface YearInReviewInput {
  year: number;
  now: Date;
  books: YearInReviewBook[];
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

export interface YearInReviewStats {
  booksFinished: BooksFinishedStat;
}

export interface YearInReview {
  year: number;
  /** True while the year is still running in the reader's timezone (shown as "so far"). */
  isInProgress: boolean;
  stats: YearInReviewStats;
}

export type YearInReviewResult = { eligible: false } | { eligible: true; review: YearInReview };

const MINIMUM_FINISHED_BOOKS = 5;

type FinishedBook = YearInReviewBook & { finishedAt: Date; pageCount: number };

/** A Finished Book in some year: READ, dated, and at or above the Reading Threshold. */
const isFinishedBook = (book: YearInReviewBook, readingThreshold: number): book is FinishedBook =>
  book.status === "READ" && book.finishedAt != null && book.pageCount != null && book.pageCount >= readingThreshold;

const getFinishedBooksInYear = (
  books: YearInReviewBook[],
  year: number,
  settings: YearInReviewSettings,
): FinishedBook[] =>
  books.filter(
    (book): book is FinishedBook =>
      isFinishedBook(book, settings.readingThreshold) && getYearInTimezone(book.finishedAt, settings.timezone) === year,
  );

const buildBooksFinishedStat = (finishedBooks: FinishedBook[], goal: number | null): BooksFinishedStat => {
  const count = finishedBooks.length;
  return goal == null ? { count } : { count, goal: { target: goal, met: count >= goal } };
};

/**
 * Builds the Year in Review for one year from plain data (no I/O).
 * Each stat has its own builder; a stat that lacks data is left out of `stats`, and the Story skips its slide.
 */
export const buildYearInReview = (input: YearInReviewInput): YearInReviewResult => {
  const finishedBooks = getFinishedBooksInYear(input.books, input.year, input.settings);
  if (finishedBooks.length < MINIMUM_FINISHED_BOOKS) return { eligible: false };

  return {
    eligible: true,
    review: {
      year: input.year,
      isInProgress: getYearInTimezone(input.now, input.settings.timezone) === input.year,
      stats: {
        booksFinished: buildBooksFinishedStat(finishedBooks, input.goal),
      },
    },
  };
};

/** Years that have a Year in Review, most recent first. */
export const listEligibleYears = (books: YearInReviewBook[], settings: YearInReviewSettings): number[] => {
  const countsByYear = new Map<number, number>();

  books.forEach((book) => {
    if (!isFinishedBook(book, settings.readingThreshold)) return;
    const year = getYearInTimezone(book.finishedAt, settings.timezone);
    countsByYear.set(year, (countsByYear.get(year) ?? 0) + 1);
  });

  return Array.from(countsByYear)
    .filter(([, count]) => count >= MINIMUM_FINISHED_BOOKS)
    .map(([year]) => year)
    .sort((a, b) => b - a);
};
