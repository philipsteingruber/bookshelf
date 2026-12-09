import type { Book } from "@/generated/prisma/client";
import { type FinishedBook, getYearInTimezone, isFinishedBook } from "@/lib/reading";

import type { StatInput, YearInReviewSettings } from "./stat-module";
import { buildStats, type YearInReviewBook, type YearInReviewStats } from "./stats";

export type { YearInReviewSettings } from "./stat-module";
export type { YearInReviewBook, YearInReviewStats } from "./stats";

/** The fields that decide whether, and in which year, a book is a Finished Book. */
export type EligibilityBook = Pick<Book, "status" | "pageCount" | "finishedAt">;

/** Everything `buildYearInReview` needs: the stats' shared input, before the year's Finished Books are picked. */
export interface YearInReviewInput extends Omit<StatInput<YearInReviewBook>, "finishedBooks"> {
  now: Date;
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

const getFinishedBooksInYear = ({
  books,
  year,
  settings,
}: Pick<YearInReviewInput, "books" | "year" | "settings">): FinishedReviewBook[] =>
  books.filter((book): book is FinishedReviewBook => getFinishedYear(book, settings) === year);

/**
 * Builds the Year in Review for one year from plain data (no I/O). Each stat is its own module,
 * combined from the list in `stats.ts`: add new stats there, not here.
 */
export const buildYearInReview = ({ now, ...input }: YearInReviewInput): YearInReviewResult => {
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
