import {
  buildReadingCalendarDays,
  getYearInTimezone,
  type ReadingCalendarShadedDay,
  toDateKey,
  withReadingCalendarLevels,
} from "@/lib/reading";

import type { PagesReadInput } from "./pages-read";
import { defineStat, statIfPresent } from "./stat-module";
import type { YearInReviewStats } from "./stats";

/** The year's Reading Calendar: each day with reading on it and its shade, for the Story's static grid. */
export interface ReadingCalendarStat {
  /** Days with reading, in date order. */
  days: ReadingCalendarShadedDay[];
  /** How many days of the year had reading on them. */
  readingDays: number;
  /**
   * Today as a date key (YYYY-MM-DD) in the reader's timezone, only while the year is still in progress, so
   * the grid can show the days after it as not yet come. Absent for a past year.
   */
  today?: string;
}

export interface ReadingCalendarStatInput extends PagesReadInput {
  /** When the review is built: decides whether the year is still in progress, and which day is today. */
  now: Date;
}

/**
 * The year's Reading Calendar, from the same days as Pages Read. Leaves out the per-book breakdown, which
 * the Story's grid doesn't show, to keep the payload small. Absent when the year has no reading day.
 */
export const buildReadingCalendarStat = ({
  year,
  now,
  books,
  progress,
  settings: { timezone },
}: ReadingCalendarStatInput): ReadingCalendarStat | undefined => {
  const days = withReadingCalendarLevels(buildReadingCalendarDays({ year, timezone, books, progress }));
  if (days.length === 0) return undefined;

  const stat: ReadingCalendarStat = {
    days: days.map(({ date, pages, level }) => ({ date, pages, level })),
    readingDays: days.length,
  };
  return getYearInTimezone(now, timezone) === year ? { ...stat, today: toDateKey(now, timezone) } : stat;
};

export const readingCalendarStat = defineStat({
  build: (input): Pick<YearInReviewStats, "readingCalendar"> =>
    statIfPresent("readingCalendar", buildReadingCalendarStat(input)),
});
