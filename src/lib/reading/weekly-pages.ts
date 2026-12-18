import { creditPagesRead } from "./page-credits";
import type { ReadingCalendarBook, ReadingCalendarProgress } from "./reading-calendar";
import { toDateKey } from "./reading-stats-utils";

export const WEEKLY_PAGES_WEEK_COUNT = 12;
/** A week's rolling average covers it and the weeks before it. */
const ROLLING_AVERAGE_WEEKS = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The Monday that starts the week of a YYYY-MM-DD date, as YYYY-MM-DD. Calendar arithmetic in UTC, so no machine timezone enters. */
const mondayOf = (dateKey: string): string => {
  const day = new Date(`${dateKey}T00:00:00Z`);
  const daysSinceMonday = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - daysSinceMonday * DAY_MS).toISOString().slice(0, 10);
};

const addDays = (dateKey: string, days: number): string =>
  new Date(new Date(`${dateKey}T00:00:00Z`).getTime() + days * DAY_MS).toISOString().slice(0, 10);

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
  /** Mean pages of this week and the three before it; null for the current week and for the first three weeks. */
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

  const currentWeekStart = mondayOf(toDateKey(now, timezone));
  const weekStarts = Array.from({ length: WEEKLY_PAGES_WEEK_COUNT }, (_, index) =>
    addDays(currentWeekStart, -7 * (WEEKLY_PAGES_WEEK_COUNT - 1 - index)),
  );
  const weeklyPages = weekStarts.map((weekStart) => pagesByWeek.get(weekStart) ?? 0);

  return weekStarts.map((weekStart, index) => {
    const isCurrentWeek = index === weekStarts.length - 1;
    const windowStart = index - (ROLLING_AVERAGE_WEEKS - 1);
    const window = windowStart < 0 ? [] : weeklyPages.slice(windowStart, index + 1);

    return {
      weekStart,
      pages: weeklyPages[index],
      isCurrentWeek,
      rollingAverage: isCurrentWeek || window.length === 0 ? null : window.reduce((a, b) => a + b, 0) / window.length,
    };
  });
};
