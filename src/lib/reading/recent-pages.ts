import { subDays } from "date-fns";

import { creditPagesRead } from "./page-credits";
import type { ReadingCalendarBook, ReadingCalendarProgress } from "./reading-calendar";
import { toDateKey } from "./reading-stats-utils";
import { buildWeeklyPages } from "./weekly-pages";

export interface RecentPagesInput {
  /** The current time; today and the current week are taken from it in the reader's timezone. */
  now: Date;
  timezone: string;
  books: ReadingCalendarBook[];
  /** All of the reader's progress on those books. */
  progress: ReadingCalendarProgress[];
}

export interface RecentPages {
  pagesToday: number;
  pagesYesterday: number;
  /** The current week, Monday to now. */
  pagesThisWeek: number;
  pagesLastWeek: number;
}

/**
 * The dashboard's "Pages today" and "Pages this week" cards with their yesterday and last-week footers. Pages come
 * from `creditPagesRead` like the weekly chart, so a Read book's unlogged pages count on its finish date and the
 * cards agree with the chart. Callers filter out Private Books before calling.
 */
export const buildRecentPages = ({ now, timezone, books, progress }: RecentPagesInput): RecentPages => {
  const today = toDateKey(now, timezone);
  const yesterday = toDateKey(subDays(now, 1), timezone);

  const pagesOn = (dateKey: string): number =>
    creditPagesRead({ books, progress })
      .filter(({ createdAt }) => toDateKey(createdAt, timezone) === dateKey)
      .reduce((sum, { pages }) => sum + pages, 0);

  const [lastWeek, thisWeek] = buildWeeklyPages({ now, timezone, books, progress }).slice(-2);

  return {
    pagesToday: pagesOn(today),
    pagesYesterday: pagesOn(yesterday),
    pagesThisWeek: thisWeek.pages,
    pagesLastWeek: lastWeek.pages,
  };
};
