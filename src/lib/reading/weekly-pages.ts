import { addWeeks, format, parseISO, startOfWeek } from "date-fns";

import { creditPagesRead } from "./page-credits";
import type { ReadingCalendarBook, ReadingCalendarProgress } from "./reading-calendar";
import { toDateKey } from "./reading-stats-utils";

const DATE_KEY_FORMAT = "yyyy-MM-dd";

export const WEEKLY_PAGES_WEEK_COUNT = 12;
/** A week's rolling average covers it and the three weeks before it, which may fall before the weeks shown. */
const ROLLING_AVERAGE_WEEKS = 4;

/** The Monday that starts the week of a YYYY-MM-DD date, as YYYY-MM-DD. */
const mondayOf = (dateKey: string): string =>
  format(startOfWeek(parseISO(dateKey), { weekStartsOn: 1 }), DATE_KEY_FORMAT);

export interface WeeklyPagesInput {
  /** The current time; the current week is taken from it in the reader's timezone. */
  now: Date;
  timezone: string;
  books: ReadingCalendarBook[];
  /** All of the reader's progress on those books. */
  progress: ReadingCalendarProgress[];
}

export interface WeeklyPages {
  /** The Monday that starts the week, YYYY-MM-DD in the reader's timezone. */
  weekStart: string;
  /** The week's Pages Read across every book. */
  pages: number;
  /** The current week is still going, so its pages are partial. */
  isCurrentWeek: boolean;
  /** Mean pages of this week and the three before it; null for the current week, which is still partial. */
  rollingAverage: number | null;
}

/**
 * Pages Read for the last 12 weeks, oldest first, weeks starting Monday in the reader's timezone. Pages come from
 * `creditPagesRead`, the credits behind Pages Read and the Reading Calendar. Callers filter out Private Books
 * before calling.
 */
export const buildWeeklyPages = ({ now, timezone, books, progress }: WeeklyPagesInput): WeeklyPages[] => {
  const pagesByWeek = new Map<string, number>();
  creditPagesRead({ books, progress }).forEach(({ createdAt, pages }) => {
    const week = mondayOf(toDateKey(createdAt, timezone));
    pagesByWeek.set(week, (pagesByWeek.get(week) ?? 0) + pages);
  });

  const currentWeek = parseISO(mondayOf(toDateKey(now, timezone)));
  // The weeks before the first one shown feed its rolling average
  const weekStarts = Array.from({ length: WEEKLY_PAGES_WEEK_COUNT + ROLLING_AVERAGE_WEEKS - 1 }, (_, index) =>
    format(addWeeks(currentWeek, index - (WEEKLY_PAGES_WEEK_COUNT + ROLLING_AVERAGE_WEEKS - 2)), DATE_KEY_FORMAT),
  );
  const weeklyPages = weekStarts.map((weekStart) => pagesByWeek.get(weekStart) ?? 0);

  return weekStarts.slice(ROLLING_AVERAGE_WEEKS - 1).map((weekStart, shownIndex) => {
    const index = shownIndex + ROLLING_AVERAGE_WEEKS - 1;
    const isCurrentWeek = shownIndex === WEEKLY_PAGES_WEEK_COUNT - 1;
    const window = weeklyPages.slice(index - (ROLLING_AVERAGE_WEEKS - 1), index + 1);

    return {
      weekStart,
      pages: weeklyPages[index],
      isCurrentWeek,
      rollingAverage: isCurrentWeek ? null : window.reduce((a, b) => a + b, 0) / window.length,
    };
  });
};
