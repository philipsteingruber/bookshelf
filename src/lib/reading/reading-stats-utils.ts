import { differenceInDays, getDayOfYear, getDaysInYear, startOfWeek, subDays } from "date-fns";
import { formatInTimeZone, toZonedTime } from "date-fns-tz";

import type { Book, ReadingProgress } from "@/generated/prisma/client";
import { calculatePagesFromProgress } from "@/lib/book";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import type { YearPosition } from "@/lib/types/goals";

import { calculateTotalPagesRead } from "./page-credits";
import type {
  DailyStats,
  OverallStats,
  ReadingProgressWithBook,
  ReadingProgressWithProgressSinceLast,
  ReadingStats,
  StreakDetails,
  WeeklyStats,
  YearlyStats,
} from "@/lib/types/reading";

import { creditBaselineRows, readingRows } from "./progress-kind";

/**
 * The entries the dashboard's page stats are measured along: reading rows and Restarts (a Restart is the baseline
 * the reading after it is credited from, but never reading activity itself) on books with a page count. An
 * Abandonment is neither.
 */
const countedBaselineRows = (progress: ReadingProgressWithBook[]): ReadingProgressWithBook[] =>
  creditBaselineRows(progress).filter((p) => p.book.pageCount != null && p.book.pageCount > 0);

/** The entries the dashboard stats count as reading activity: reading rows on books with a page count. */
const countedReadingRows = (progress: ReadingProgressWithBook[]): ReadingProgressWithBook[] =>
  readingRows(countedBaselineRows(progress));

/**
 * How far a book's progress rose over a period: the period's highest progress above `baseline` (the book's progress
 * before the period). A Restart in the period ends that rise and the reading after it rises again from zero, so
 * pages read again after a Restart count. `periodEntries` are the book's baseline entries in the period, oldest first.
 */
const progressGainOverPeriod = (baseline: number, periodEntries: ReadingProgressWithBook[]): number => {
  let gain = 0;
  let start = baseline;
  let highest = baseline;

  periodEntries.forEach((entry) => {
    if (entry.kind === "RESTART") {
      gain += Math.max(0, highest - start);
      start = 0;
      highest = 0;
    } else {
      highest = Math.max(highest, entry.progress);
    }
  });

  return gain + Math.max(0, highest - start);
};

const byCreatedAt = (a: ReadingProgressWithBook, b: ReadingProgressWithBook): number =>
  a.createdAt.getTime() - b.createdAt.getTime();

export const getYearInTimezone = (date: Date, timezone: string): number =>
  parseInt(formatInTimeZone(date, timezone, "yyyy"), 10);

/** Where `now` falls in its calendar year in the reader's timezone: the year, its day and its length. */
export const getYearPositionInTimezone = (now: Date, timezone: string): YearPosition => {
  const [year, month, day] = toDateKey(now, timezone).split("-").map(Number);
  // Built from the reader's calendar date, so the machine's own timezone can't shift it
  const localDate = new Date(year, month - 1, day);

  return { year, dayOfYear: getDayOfYear(localDate), daysInYear: getDaysInYear(localDate) };
};

type FinishableBook = Pick<Book, "status" | "finishedAt" | "pageCount">;

/** A book narrowed by `isFinishedBook`: its finish date and page count are known. */
export type FinishedBook<T extends FinishableBook = Book> = T & { finishedAt: Date; pageCount: number };

/**
 * A Finished Book (in whichever year its `finishedAt` falls): status READ, a finish date,
 * and a page count at or above the Reading Threshold.
 */
export const isFinishedBook = <T extends FinishableBook>(book: T, readingThreshold: number): book is FinishedBook<T> =>
  book.status === "READ" && book.finishedAt != null && book.pageCount != null && book.pageCount >= readingThreshold;

/**
 * The day (YYYY-MM-DD) a moment falls on in a specific timezone.
 */
export const toDateKey = (date: Date, timezone: string): string => formatInTimeZone(date, timezone, "yyyy-MM-dd");

/**
 * Gets today's date key in a specific timezone, as of `now`.
 */
const getTodayKey = (timezone: string, now: Date): string => toDateKey(now, timezone);

/**
 * Gets yesterday's date key in a specific timezone, as of `now`.
 */
const getYesterdayKey = (timezone: string, now: Date): string => toDateKey(subDays(now, 1), timezone);

/**
 * Transforms a chronologically-ordered array of reading progress entries
 * by adding `progressSinceLast` to each entry.
 *
 * @param history - Array of reading progress entries (must be in chronological order)
 * @returns Transformed array with progressSinceLast calculated for each entry
 */
export function transformProgressHistory(history: ReadingProgress[]): ReadingProgressWithProgressSinceLast[] {
  const transformed: ReadingProgressWithProgressSinceLast[] = [];
  let lastProgress = 0;

  history.forEach((element) => {
    transformed.push({
      ...element,
      progressSinceLast: element.progress - lastProgress,
    });
    lastProgress = element.progress;
  });

  return transformed;
}

const groupByDay = (
  progress: ReadingProgressWithBook[],
  timezone: string = DEFAULT_TIMEZONE,
): Map<string, ReadingProgressWithBook[]> => {
  const grouped = new Map<string, ReadingProgressWithBook[]>();

  progress.forEach((entry) => {
    const dayKey = formatInTimeZone(entry.createdAt, timezone, "yyyy-MM-dd");
    const existing = grouped.get(dayKey) || [];
    grouped.set(dayKey, [...existing, entry]);
  });

  return grouped;
};
const groupByWeek = (
  progress: ReadingProgressWithBook[],
  timezone: string = DEFAULT_TIMEZONE,
): Map<string, ReadingProgressWithBook[]> => {
  const grouped = new Map<string, ReadingProgressWithBook[]>();

  progress.forEach((entry) => {
    // Convert to timezone first, then find week start
    const zonedDate = toZonedTime(entry.createdAt, timezone);
    const weekStart = startOfWeek(zonedDate, { weekStartsOn: 1 });
    const weekKey = formatInTimeZone(weekStart, timezone, "yyyy-MM-dd");
    const existing = grouped.get(weekKey) || [];
    grouped.set(weekKey, [...existing, entry]);
  });

  return grouped;
};

/**
 * Calculates total pages read for each day with reading on it, across all books.
 * For each day, sums up pages read from all books by comparing max progress
 * that day against the baseline (last progress before that day, a Restart's 0 included).
 */
const calculatePagesPerDay = (
  progress: ReadingProgressWithBook[],
  timezone: string = DEFAULT_TIMEZONE,
): Map<string, number> => {
  const baselineProgress = countedBaselineRows(progress);
  // Only reading makes a day: a day with nothing but a Restart is no reading day
  const progressByDay = groupByDay(readingRows(baselineProgress), timezone);
  const baselineProgressByDay = groupByDay(baselineProgress, timezone);
  const pagesPerDay = new Map<string, number>();

  // Group all entries by book to find baselines
  const allEntriesByBook = new Map<number, ReadingProgressWithBook[]>();
  baselineProgress.forEach((entry) => {
    const bookEntries = allEntriesByBook.get(entry.bookId) || [];
    allEntriesByBook.set(entry.bookId, [...bookEntries, entry]);
  });

  // Sort dates chronologically
  const sortedDates = Array.from(progressByDay.keys()).sort();

  for (const dateKey of sortedDates) {
    const dayEntries = progressByDay.get(dateKey) || [];
    const readBookIds = new Set(dayEntries.map((entry) => entry.bookId));

    // Group the day's entries, Restarts included, by each book read on it
    const dayByBook = new Map<number, ReadingProgressWithBook[]>();
    (baselineProgressByDay.get(dateKey) || [])
      .filter((entry) => readBookIds.has(entry.bookId))
      .forEach((entry) => {
        const bookEntries = dayByBook.get(entry.bookId) || [];
        dayByBook.set(entry.bookId, [...bookEntries, entry]);
      });

    let totalPagesForDay = 0;

    dayByBook.forEach((entries, bookId) => {
      const allBookEntries = allEntriesByBook.get(bookId) || [];

      // Find the last entry before this day for this book
      // Compare using the date key to ensure timezone consistency
      const entriesBeforeDay = allBookEntries
        .filter((e) => {
          const entryDateKey = formatInTimeZone(e.createdAt, timezone, "yyyy-MM-dd");
          return entryDateKey < dateKey;
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

      const baseline = entriesBeforeDay.length > 0 ? entriesBeforeDay[0].progress : 0;

      // A drop (a correction, or a Restart earlier that day) is clamped to no gain rather than a negative one,
      // which would fail the streak-qualifying threshold for that day.
      const progressGain = progressGainOverPeriod(baseline, entries.toSorted(byCreatedAt));

      totalPagesForDay += calculatePagesFromProgress(progressGain, entries[0].book.pageCount);
    });

    pagesPerDay.set(dateKey, totalPagesForDay);
  }

  return pagesPerDay;
};

// A finished book (finishedAt set) is credited its full page count once,
// matching calculateYearlyStats. An unfinished book is credited its highest
// logged progress.
export const calculatePagesForBook = (
  entries: ReadingProgressWithBook[],
  book: Pick<Book, "pageCount" | "finishedAt">,
): number => {
  if (book.finishedAt !== null) return book.pageCount ?? 0;

  const maxProgress = entries.length > 0 ? Math.max(...entries.map((e) => e.progress)) : 0;
  return calculatePagesFromProgress(maxProgress, book.pageCount);
};

export const calculateDailyStats = (progress: ReadingProgressWithBook[], timezone: string, now: Date): DailyStats => {
  const validProgress = countedReadingRows(progress);

  if (validProgress.length === 0) {
    return { pagesToday: 0, pagesYesterday: 0, averagePagesPerDay: 0 };
  }

  const progressByDay = groupByDay(validProgress, timezone);
  const pagesPerDay = calculatePagesPerDay(progress, timezone);

  const today = getTodayKey(timezone, now);
  const yesterday = getYesterdayKey(timezone, now);

  const pagesToday = pagesPerDay.get(today) ?? 0;
  const pagesYesterday = pagesPerDay.get(yesterday) ?? 0;

  let totalPages = 0;
  const entriesByBook = new Map<number, ReadingProgressWithBook[]>();
  validProgress.forEach((entry) => {
    const existing = entriesByBook.get(entry.bookId) ?? [];
    entriesByBook.set(entry.bookId, [...existing, entry]);
  });
  entriesByBook.forEach((entries) => {
    totalPages += calculatePagesForBook(entries, entries[0]!.book);
  });

  const activeDays = progressByDay.size;
  const averagePagesPerDay = activeDays > 0 ? totalPages / activeDays : 0;

  return { pagesToday, pagesYesterday, averagePagesPerDay };
};

export const calculateWeeklyStats = (
  progress: ReadingProgressWithBook[],
  timezone: string = DEFAULT_TIMEZONE,
): WeeklyStats => {
  // Restarts included: a week's pages are measured from the Restart's 0, though a Restart alone credits nothing
  const validProgress = countedBaselineRows(progress);

  if (validProgress.length === 0) {
    return {
      pagesThisWeek: 0,
      pagesLastWeek: 0,
    };
  }

  const progressByWeek = groupByWeek(validProgress, timezone);

  // Get current time in timezone, then find week starts
  const nowInTimezone = toZonedTime(new Date(), timezone);
  const thisWeekStart = startOfWeek(nowInTimezone, { weekStartsOn: 1 });
  const lastWeekStart = startOfWeek(subDays(nowInTimezone, 7), {
    weekStartsOn: 1,
  });

  const thisWeekKey = formatInTimeZone(thisWeekStart, timezone, "yyyy-MM-dd");
  const lastWeekKey = formatInTimeZone(lastWeekStart, timezone, "yyyy-MM-dd");

  // Group all entries by book to find baselines
  const allEntriesByBook = new Map<number, ReadingProgressWithBook[]>();
  validProgress.forEach((entry) => {
    const bookEntries = allEntriesByBook.get(entry.bookId) || [];
    allEntriesByBook.set(entry.bookId, [...bookEntries, entry]);
  });

  const calculateWeekPages = (weekEntries: ReadingProgressWithBook[], weekStartKey: string): number => {
    // Group week entries by book
    const weekByBook = new Map<number, ReadingProgressWithBook[]>();
    weekEntries.forEach((entry) => {
      const bookEntries = weekByBook.get(entry.bookId) || [];
      weekByBook.set(entry.bookId, [...bookEntries, entry]);
    });

    let weekPages = 0;
    weekByBook.forEach((entries, bookId) => {
      const allBookEntries = allEntriesByBook.get(bookId) || [];

      // Find the last entry before this week started (compare week keys)
      const entriesBeforeWeek = allBookEntries
        .filter((e) => {
          const entryZoned = toZonedTime(e.createdAt, timezone);
          const entryWeekStart = startOfWeek(entryZoned, { weekStartsOn: 1 });
          const entryWeekKey = formatInTimeZone(entryWeekStart, timezone, "yyyy-MM-dd");
          return entryWeekKey < weekStartKey;
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

      const baseline = entriesBeforeWeek.length > 0 ? entriesBeforeWeek[0].progress : 0;

      const progressGain = progressGainOverPeriod(baseline, entries.toSorted(byCreatedAt));

      weekPages += calculatePagesFromProgress(progressGain, entries[0].book.pageCount);
    });

    return weekPages;
  };

  const pagesThisWeek = calculateWeekPages(progressByWeek.get(thisWeekKey) || [], thisWeekKey);
  const pagesLastWeek = calculateWeekPages(progressByWeek.get(lastWeekKey) || [], lastWeekKey);

  return {
    pagesThisWeek,
    pagesLastWeek,
  };
};

export const calculateYearlyStats = (
  books: FinishableBook[],
  readingGoalThreshold: number,
  timezone: string = DEFAULT_TIMEZONE,
): YearlyStats => {
  const finishedBooks = books.filter((book) => isFinishedBook(book, readingGoalThreshold));

  if (finishedBooks.length === 0) return { booksFinishedByYear: [] };

  const booksByYear = new Map<number, number>();

  finishedBooks.forEach((book) => {
    const year = getYearInTimezone(book.finishedAt, timezone);
    booksByYear.set(year, (booksByYear.get(year) ?? 0) + 1);
  });

  return {
    booksFinishedByYear: Array.from(booksByYear.entries(), ([year, count]) => ({
      year,
      count,
    })).sort((a, b) => b.year - a.year),
  } satisfies YearlyStats;
};

export const calculateOverallStats = (
  progress: ReadingProgressWithBook[],
  timezone: string = DEFAULT_TIMEZONE,
): OverallStats => {
  const validProgress = countedReadingRows(progress);

  if (validProgress.length === 0) {
    return {
      activeDays: 0,
      totalPagesRead: 0,
      averagePagesPerWeek: 0,
      weeksActive: 0,
    };
  }

  const progressByDay = groupByDay(validProgress, timezone);
  const progressByWeek = groupByWeek(validProgress, timezone);

  const activeDays = progressByDay.size;
  const weeksActive = progressByWeek.size;

  // The same per-entry rule as the Reading Calendar, so the lifetime total equals the sum of every year's Pages Read
  // Restarts included: pages read again after one count again
  const baselineProgress = countedBaselineRows(progress);
  const books = [...new Map(baselineProgress.map((entry) => [entry.bookId, entry.book])).values()];
  const totalPagesRead = calculateTotalPagesRead({ books, progress: baselineProgress });

  const averagePagesPerWeek = weeksActive > 0 ? Math.round(totalPagesRead / weeksActive) : 0;

  return { activeDays, totalPagesRead, averagePagesPerWeek, weeksActive };
};

/**
 * Returns all date keys (YYYY-MM-DD) that meet the minimum pages threshold, sorted chronologically.
 */
export const getQualifyingDays = (
  progress: ReadingProgressWithBook[],
  minimumPagesForStreak: number = 0,
  timezone: string = DEFAULT_TIMEZONE,
): string[] => {
  if (progress.length === 0) {
    return [];
  }

  const pagesPerDay = calculatePagesPerDay(progress, timezone);

  return Array.from(pagesPerDay.entries())
    .filter(([_, pages]) => pages >= minimumPagesForStreak)
    .map(([dateKey]) => dateKey)
    .sort();
};

/**
 * Helper to parse a date key (YYYY-MM-DD) into a Date object (UTC midnight).
 */
const parseDateKey = (dateKey: string): Date => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

/**
 * Helper to calculate difference in days between two date keys.
 */
const daysBetweenKeys = (key1: string, key2: string): number => {
  const date1 = parseDateKey(key1);
  const date2 = parseDateKey(key2);
  return differenceInDays(date2, date1);
};

export interface StreakRun {
  days: number;
  /** First day of the run (YYYY-MM-DD). */
  start: string;
  /** Last day of the run (YYYY-MM-DD). */
  end: string;
}

/**
 * Finds the longest run of consecutive days in chronologically sorted date keys (YYYY-MM-DD).
 * The earliest run wins a tie. Returns null when there are no date keys.
 */
export const findLongestStreakRun = (sortedDateKeys: string[]): StreakRun | null => {
  if (sortedDateKeys.length === 0) return null;

  let longest: StreakRun = { days: 1, start: sortedDateKeys[0], end: sortedDateKeys[0] };
  let current: StreakRun = longest;

  for (let i = 1; i < sortedDateKeys.length; i++) {
    const dateKey = sortedDateKeys[i];
    current =
      daysBetweenKeys(sortedDateKeys[i - 1], dateKey) === 1
        ? { ...current, days: current.days + 1, end: dateKey }
        : { days: 1, start: dateKey, end: dateKey };
    if (current.days > longest.days) longest = current;
  }

  return longest;
};

export const calculateStreakDetails = (
  progress: ReadingProgressWithBook[],
  minimumPagesForStreak: number,
  timezone: string,
  now: Date,
): StreakDetails => {
  if (progress.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      isActiveToday: false,
      streakStart: null,
    };
  }

  const activeDateKeys = getQualifyingDays(progress, minimumPagesForStreak, timezone);

  if (activeDateKeys.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      isActiveToday: false,
      streakStart: null,
    };
  }

  const todayKey = getTodayKey(timezone, now);
  const yesterdayKey = getYesterdayKey(timezone, now);
  const isActiveToday = activeDateKeys.includes(todayKey);

  let currentStreak = 0;
  let streakStart: Date | null = null;

  const longestStreak = findLongestStreakRun(activeDateKeys)?.days ?? 0;

  // Calculate current streak
  const lastActiveDateKey = activeDateKeys[activeDateKeys.length - 1];

  if (lastActiveDateKey === todayKey || lastActiveDateKey === yesterdayKey) {
    currentStreak = 1;
    streakStart = parseDateKey(lastActiveDateKey);

    for (let i = activeDateKeys.length - 2; i >= 0; i--) {
      const daysDiff = daysBetweenKeys(activeDateKeys[i], activeDateKeys[i + 1]);

      if (daysDiff === 1) {
        currentStreak++;
        streakStart = parseDateKey(activeDateKeys[i]);
      } else {
        break;
      }
    }
  } else {
    currentStreak = 0;
    streakStart = null;
  }

  return { currentStreak, longestStreak, isActiveToday, streakStart };
};

export const calculateReadingStats = (
  progress: ReadingProgressWithBook[],
  threshold: number | undefined,
  timezone: string,
  now: Date,
): ReadingStats => {
  return {
    daily: calculateDailyStats(progress, timezone, now),
    weekly: calculateWeeklyStats(progress, timezone),
    overall: calculateOverallStats(progress, timezone),
    streak: calculateStreakDetails(progress, threshold ?? 0, timezone, now),
  };
};
