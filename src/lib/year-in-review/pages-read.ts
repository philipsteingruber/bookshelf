import { buildReadingCalendarDays, monthIndexOfDateKey, sumPagesRead } from "@/lib/reading";
import type { ReadingCalendarBook, ReadingCalendarDay, ReadingCalendarProgress } from "@/lib/reading";

import { defineStat } from "./stat-module";
import type { YearInReviewStats } from "./stats";

export interface PagesReadInput {
  year: number;
  books: ReadingCalendarBook[];
  progress: ReadingCalendarProgress[];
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
const calculatePagesByMonth = (days: ReadingCalendarDay[]): number[] => {
  const pagesByMonth: number[] = Array.from({ length: MONTHS_IN_YEAR }, () => 0);

  days.forEach((day) => {
    pagesByMonth[monthIndexOfDateKey(day.date)] += day.pages;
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
export const buildPagesReadStats = ({
  year,
  books,
  progress,
  settings: { timezone },
}: PagesReadInput): PagesReadStats => {
  const days = buildReadingCalendarDays({ year, timezone, books, progress });
  const total = sumPagesRead(days);
  const pagesByMonth = calculatePagesByMonth(days);
  const busiestMonth = buildBusiestMonthStat(pagesByMonth);

  return busiestMonth ? { pagesRead: { total }, busiestMonth } : { pagesRead: { total } };
};

export const pagesReadStat = defineStat({ build: buildPagesReadStats });
