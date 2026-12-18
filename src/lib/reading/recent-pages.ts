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
  /** Pages Read in the last 90 days, today included, divided by the reading days among them. */
  averagePagesPerDay: number;
  /** Pages Read in the same 90 days, spread over the calendar weeks in them. */
  pagesPerWeek: number;
}

/** The days, ending today, that the average pages per day covers. */
const AVERAGE_WINDOW_DAYS = 90;

/**
 * The dashboard's page cards: "Pages today" and "Pages this week" with their yesterday and last-week footers, and
 * "Avg. pages/day". Pages come from `creditPagesRead` like the weekly chart, over the reader's whole history, so a
 * Read book's unlogged pages count on its finish date and reading before a window is never credited inside it.
 * Callers filter out Private Books before calling.
 */
export const buildRecentPages = ({ now, timezone, books, progress }: RecentPagesInput): RecentPages => {
  const pagesByDay = new Map<string, number>();
  creditPagesRead({ books, progress }).forEach(({ createdAt, pages }) => {
    const day = toDateKey(createdAt, timezone);
    pagesByDay.set(day, (pagesByDay.get(day) ?? 0) + pages);
  });

  const today = toDateKey(now, timezone);
  const yesterday = toDateKey(subDays(now, 1), timezone);
  const windowStart = toDateKey(subDays(now, AVERAGE_WINDOW_DAYS - 1), timezone);

  const pagesPerReadingDay = [...pagesByDay]
    .filter(([day]) => day >= windowStart && day <= today)
    .map(([, pages]) => pages);
  const windowPages = pagesPerReadingDay.reduce((sum, pages) => sum + pages, 0);

  const [lastWeek, thisWeek] = buildWeeklyPages({ now, timezone, books, progress }).slice(-2);

  return {
    pagesToday: pagesByDay.get(today) ?? 0,
    pagesYesterday: pagesByDay.get(yesterday) ?? 0,
    pagesThisWeek: thisWeek.pages,
    pagesLastWeek: lastWeek.pages,
    averagePagesPerDay: pagesPerReadingDay.length > 0 ? windowPages / pagesPerReadingDay.length : 0,
    pagesPerWeek: windowPages / (AVERAGE_WINDOW_DAYS / 7),
  };
};
