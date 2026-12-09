import type { Book } from "@/generated/prisma/client";
import { getYearInTimezone, isFinishedBook } from "@/lib/reading/reading-stats-utils";

export type YearInReviewBook = Pick<
  Book,
  "id" | "status" | "pageCount" | "finishedAt" | "title" | "author" | "coverUrl" | "rating"
>;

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

/** A rated Finished Book, as shown on the highest-rated slide and the Summary Card. */
export interface RatedBook {
  id: number;
  title: string;
  author: string;
  coverUrl: string | null;
  rating: number;
  finishedAt: Date;
}

export interface HighestRatedStat {
  rating: number;
  /** Every Finished Book tied at `rating`. */
  books: RatedBook[];
  /** Up to five rated Finished Books for the Summary Card: highest rating first, then most recently finished. */
  topFive: RatedBook[];
}

export interface YearInReviewStats {
  booksFinished: BooksFinishedStat;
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

const MINIMUM_FINISHED_BOOKS = 5;

type FinishedBook = YearInReviewBook & { finishedAt: Date; pageCount: number };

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

const toRatedBooks = (finishedBooks: FinishedBook[]): RatedBook[] =>
  finishedBooks.flatMap(({ id, title, author, coverUrl, rating, finishedAt }) =>
    rating == null ? [] : [{ id, title, author, coverUrl, rating, finishedAt }],
  );

const TOP_RATED_LIMIT = 5;

const byRatingThenMostRecent = (a: RatedBook, b: RatedBook): number =>
  b.rating - a.rating || b.finishedAt.getTime() - a.finishedAt.getTime();

const buildHighestRatedStat = (finishedBooks: FinishedBook[]): HighestRatedStat | undefined => {
  const ratedBooks = toRatedBooks(finishedBooks).sort(byRatingThenMostRecent);
  if (ratedBooks.length === 0) return undefined;
  const { rating } = ratedBooks[0];
  return {
    rating,
    books: ratedBooks.filter((book) => book.rating === rating),
    topFive: ratedBooks.slice(0, TOP_RATED_LIMIT),
  };
};

/**
 * Builds the Year in Review for one year from plain data (no I/O).
 * Each stat has its own builder; a stat that lacks data is left out of `stats`, and the Story skips its slide.
 */
export const buildYearInReview = (input: YearInReviewInput): YearInReviewResult => {
  const finishedBooks = getFinishedBooksInYear(input.books, input.year, input.settings);
  if (finishedBooks.length < MINIMUM_FINISHED_BOOKS) return { eligible: false };

  const highestRated = buildHighestRatedStat(finishedBooks);

  return {
    eligible: true,
    review: {
      year: input.year,
      isInProgress: getYearInTimezone(input.now, input.settings.timezone) === input.year,
      stats: {
        booksFinished: buildBooksFinishedStat(finishedBooks, input.goal),
        ...(highestRated && { highestRated }),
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

/** Parses the year route segment; null means there can be no review for it (shown as not found). */
export const parseReviewYear = (segment: string): number | null => {
  if (!/^\d{4}$/.test(segment)) return null;
  const year = parseInt(segment, 10);
  return year >= 1 ? year : null;
};
