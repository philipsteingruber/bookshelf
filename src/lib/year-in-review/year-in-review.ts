import type { Book } from "@/generated/prisma/client";
import type { StreakRun } from "@/lib/reading/reading-stats-utils";
import {
  findLongestStreakRun,
  getQualifyingDays,
  getYearInTimezone,
  isFinishedBook,
} from "@/lib/reading/reading-stats-utils";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

import type { BusiestMonthStat, PagesReadStat } from "./pages-read";
import { buildPagesReadStats } from "./pages-read";

export type YearInReviewBook = Pick<
  Book,
  "id" | "status" | "pageCount" | "finishedAt" | "title" | "author" | "coverUrl" | "rating" | "abandonedAt"
>;

export interface YearInReviewSettings {
  timezone: string;
  readingThreshold: number;
}

export interface YearInReviewInput {
  year: number;
  now: Date;
  books: YearInReviewBook[];
  /** All of the reader's logged progress, not only the year's: earlier entries are the baseline for Pages Read and each day's streak pages. */
  progress: ReadingProgressWithBook[];
  goal: number | null;
  /** The reader's minimum-pages-for-streak setting: a day with fewer pages read doesn't extend a streak. */
  minimumPagesForStreak: number;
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

/** The year's longest run of consecutive qualifying reading days; `start`/`end` are date keys (YYYY-MM-DD). */
export type LongestStreakStat = StreakRun;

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
  pagesRead?: PagesReadStat;
  /** Absent when nothing was read in the year. */
  busiestMonth?: BusiestMonthStat;
  /** Absent when the year has no qualifying reading day. */
  longestStreak?: LongestStreakStat;
  abandoned: AbandonedStat;
  bookLength?: BookLengthStat;
  /** Absent when no author has more than one Finished Book. */
  topAuthors?: TopAuthorsStat;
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

const buildLongestStreakStat = (input: YearInReviewInput): LongestStreakStat | null => {
  // Qualifying days are computed from all progress so each day's pages are measured against the previous
  // entry, even one from the year before; only then are they clipped to the year.
  const qualifyingDays = getQualifyingDays(input.progress, input.minimumPagesForStreak, input.settings.timezone);
  const yearPrefix = `${input.year}-`;
  const daysInYear = qualifyingDays.filter((dateKey) => dateKey.startsWith(yearPrefix));
  return findLongestStreakRun(daysInYear);
};

/** Spreads into `stats`, leaving the key out entirely when the stat is absent. */
const withLongestStreakStat = (input: YearInReviewInput): Pick<YearInReviewStats, "longestStreak"> => {
  const longestStreak = buildLongestStreakStat(input);
  return longestStreak ? { longestStreak } : {};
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

  const bookLength = buildBookLengthStat(finishedBooks);
  const topAuthors = buildTopAuthorsStat(finishedBooks);
  const highestRated = buildHighestRatedStat(finishedBooks);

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
        ...withLongestStreakStat(input),
        abandoned: buildAbandonedStat(input.books, input.year, input.settings),
        ...(bookLength && { bookLength }),
        ...(topAuthors && { topAuthors }),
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
