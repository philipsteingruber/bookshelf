import { buildReadingCalendarDays } from "@/lib/reading";
import type { ReadingCalendarBook, ReadingCalendarProgress } from "@/lib/reading";

import { defineStat } from "./stat-module";
import type { YearInReviewStats } from "./stats";

export type PagesReadBook = ReadingCalendarBook;
export type PagesReadProgress = ReadingCalendarProgress;

export interface PagesReadInput {
  year: number;
  books: PagesReadBook[];
  progress: PagesReadProgress[];
  settings: { timezone: string };
}

const MONTHS_IN_YEAR = 12;

export interface PagesReadStat {
  total: number;
}

export interface BusiestMonthStat {
  /** Calendar month, 1 (January) to 12 (December), in the reader's timezone. */
  month: number;
  pages: number;
}

export type PagesReadStats = Pick<YearInReviewStats, "pagesRead" | "busiestMonth">;

/**
 * Pages read in each calendar month of the year (index 0 = January), in the reader's timezone: each month
 * is the sum of its Reading Calendar days, so the two can't disagree.
 */
const calculatePagesByMonth = ({ year, books, progress, settings: { timezone } }: PagesReadInput): number[] => {
  const pagesByMonth: number[] = Array.from({ length: MONTHS_IN_YEAR }, () => 0);

  buildReadingCalendarDays({ year, timezone, books, progress }).forEach((day) => {
    // A day's date key is YYYY-MM-DD, so its month is characters 5-6
    const monthIndex = parseInt(day.date.slice(5, 7), 10) - 1;
    pagesByMonth[monthIndex] += day.pages;
  });

  return pagesByMonth;
};

const buildBusiestMonthStat = (pagesByMonth: number[]): BusiestMonthStat | undefined => {
  const pages = Math.max(...pagesByMonth);
  // indexOf finds the first match, so the earliest month wins a tie
  return pages > 0 ? { month: pagesByMonth.indexOf(pages) + 1, pages } : undefined;
};

/**
 * Pages Read for one year and its busiest month. Independent of the Reading Threshold: every book with
 * progress in the year counts, whether finished, still being read or abandoned.
 */
export const buildPagesReadStats = (input: PagesReadInput): PagesReadStats => {
  const pagesByMonth = calculatePagesByMonth(input);
  const total = pagesByMonth.reduce((sum, pages) => sum + pages, 0);
  const busiestMonth = buildBusiestMonthStat(pagesByMonth);

  return busiestMonth ? { pagesRead: { total }, busiestMonth } : { pagesRead: { total } };
};

export const pagesReadStat = defineStat({ build: buildPagesReadStats });
