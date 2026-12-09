import type { Book } from "@/generated/prisma/client";
import { getYearInTimezone, isFinishedBook } from "@/lib/reading/reading-stats-utils";

export type YearInReviewBook = Pick<Book, "id" | "status" | "pageCount" | "finishedAt" | "title" | "author" | "abandonedAt">;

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

export interface AbandonedStat {
  /** Zero is a valid stat: the Story celebrates a year with no Abandoned Books instead of skipping it. */
  count: number;
}

export interface ReviewBookSummary {
  id: number;
  title: string;
  author: string;
  pageCount: number;
}

export interface BookLengthStat {
  longest: ReviewBookSummary;
  shortest: ReviewBookSummary;
}

export interface TopAuthorsStat {
  /** Every author tied at the highest Finished Book count, alphabetically. */
  authors: string[];
  bookCount: number;
}

export interface YearInReviewStats {
  booksFinished: BooksFinishedStat;
  abandoned: AbandonedStat;
  bookLength?: BookLengthStat;
  /** Absent when no author has more than one Finished Book. */
  topAuthors?: TopAuthorsStat;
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

const buildAbandonedStat = (
  books: YearInReviewBook[],
  year: number,
  settings: YearInReviewSettings,
): AbandonedStat => ({
  count: books.filter(
    (book) =>
      book.status === "DNF" &&
      book.abandonedAt != null &&
      getYearInTimezone(book.abandonedAt, settings.timezone) === year,
  ).length,
});

const toBookSummary = ({ id, title, author, pageCount }: FinishedBook): ReviewBookSummary => ({
  id,
  title,
  author,
  pageCount,
});

const buildBookLengthStat = (finishedBooks: FinishedBook[]): BookLengthStat | undefined => {
  const byLengthDescending = [...finishedBooks].sort((a, b) => b.pageCount - a.pageCount);
  const longest = byLengthDescending[0];
  const shortest = byLengthDescending[byLengthDescending.length - 1];
  if (!longest || !shortest) return undefined;
  return { longest: toBookSummary(longest), shortest: toBookSummary(shortest) };
};

const buildTopAuthorsStat = (finishedBooks: FinishedBook[]): TopAuthorsStat | undefined => {
  const countsByAuthor = new Map<string, number>();
  finishedBooks.forEach(({ author }) => countsByAuthor.set(author, (countsByAuthor.get(author) ?? 0) + 1));

  // A "top author" with a single book is meaningless, so the stat (and its slide) is left out
  const bookCount = Math.max(0, ...countsByAuthor.values());
  if (bookCount <= 1) return undefined;

  const authors = Array.from(countsByAuthor)
    .filter(([, count]) => count === bookCount)
    .map(([author]) => author)
    .sort((a, b) => a.localeCompare(b));
  return { authors, bookCount };
};

/**
 * Builds the Year in Review for one year from plain data (no I/O).
 * Each stat has its own builder; a stat that lacks data is left out of `stats`, and the Story skips its slide.
 */
export const buildYearInReview = (input: YearInReviewInput): YearInReviewResult => {
  const finishedBooks = getFinishedBooksInYear(input.books, input.year, input.settings);
  if (finishedBooks.length < MINIMUM_FINISHED_BOOKS) return { eligible: false };

  const bookLength = buildBookLengthStat(finishedBooks);
  const topAuthors = buildTopAuthorsStat(finishedBooks);

  return {
    eligible: true,
    review: {
      year: input.year,
      isInProgress: getYearInTimezone(input.now, input.settings.timezone) === input.year,
      stats: {
        booksFinished: buildBooksFinishedStat(finishedBooks, input.goal),
        abandoned: buildAbandonedStat(input.books, input.year, input.settings),
        ...(bookLength && { bookLength }),
        ...(topAuthors && { topAuthors }),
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
