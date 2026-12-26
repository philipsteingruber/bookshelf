import { addDays, differenceInDays, format, isSameYear, isToday, isYesterday, startOfDay } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";

import { DEFAULT_TIMEZONE } from "@/lib/constants";
import type { ReadingProgressWithProgressSinceLast } from "@/lib/types";

import { daysBetweenKeys, toDateKey } from "./reading-stats-utils";

/**
 * Formats a date as a compact relative string for chart X-axis labels
 * Uses week grouping after 7 days to reduce label clutter
 * - "Today" / "Yesterday" for very recent
 * - "3d ago" for last week
 * - "2w ago" for last month
 * - "Jan 5" for older dates
 * - "Tomorrow" / "+2d" / "+2w" / "Jan 5" for future dates
 */
export const formatRelativeDateCompact = (date: Date): string => {
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";

  const today = startOfDay(new Date());
  const targetDay = startOfDay(date);
  const daysDiff = differenceInDays(today, targetDay);

  // Handle future dates (for the graph's projection)
  if (daysDiff < 0) {
    const futureDays = Math.abs(daysDiff);
    if (futureDays === 1) return "Tomorrow";
    if (futureDays < 7) return `+${futureDays}d`;
    if (futureDays < 30) return `+${Math.floor(futureDays / 7)}w`;
    return format(date, "MMM d");
  }

  if (daysDiff < 7) return `${daysDiff}d ago`;
  if (daysDiff < 30) return `${Math.floor(daysDiff / 7)}w ago`;

  return format(date, "MMM d");
};

/**
 * Formats a date as a precise relative string for table displays
 * Switches to absolute dates after 7 days to avoid ambiguity
 * - "Today" / "Yesterday" for very recent
 * - "2d ago" through "6d ago" for days 2-6
 * - "Jan 24" for 7+ days ago
 * - "Tomorrow" / "+2d" through "+6d" / "Jan 30" for future dates
 */
export const formatRelativeDatePrecise = (date: Date): string => {
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";

  const today = startOfDay(new Date());
  const targetDay = startOfDay(date);
  const daysDiff = differenceInDays(today, targetDay);

  // Handle future dates
  if (daysDiff < 0) {
    const futureDays = Math.abs(daysDiff);
    if (futureDays === 1) return "Tomorrow";
    if (futureDays < 7) return `+${futureDays}d`;
    return format(date, "MMM d");
  }

  if (daysDiff < 7) return `${daysDiff}d ago`;

  return format(date, "MMM d");
};

/**
 * Formats a date as a full timestamp for display in tooltips/modals
 * Example: "Jan 9, 2026 at 3:45 PM"
 */
export const formatFullTimestamp = (date: Date): string => {
  return format(date, "PPpp");
};

/**
 * Formats a date for estimated completion display
 * Shows year only if different from current year
 * Example: "January 15" or "January 15, 2027"
 */
export const formatEstimatedDate = (date: Date): string => {
  return format(date, isSameYear(date, new Date()) ? "MMMM d" : "MMMM d, yyyy");
};

/**
 * Aggregates reading progress entries by day
 * If multiple entries exist for the same day, keeps the latest one
 * Returns sorted array (oldest to newest)
 */
export const aggregateByDay = (
  readingHistory: ReadingProgressWithProgressSinceLast[],
  timezone: string = DEFAULT_TIMEZONE,
): ReadingProgressWithProgressSinceLast[] => {
  const byDay = new Map<string, ReadingProgressWithProgressSinceLast>();

  readingHistory.forEach((entry) => {
    const dayKey = formatInTimeZone(entry.createdAt, timezone, "yyyy-MM-dd");
    const existing = byDay.get(dayKey);

    if (!existing || entry.createdAt > existing.createdAt) {
      byDay.set(dayKey, entry);
    }
  });

  return Array.from(byDay.values()).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
};

/**
 * The average progress (%) per day between the first and the last day with an entry; 0 without two such days.
 * The first day's own progress is left out: the entries don't show how long it took.
 */
export const calculateAveragePace = (
  readingHistory: ReadingProgressWithProgressSinceLast[],
  timezone: string,
): number => {
  const days = aggregateByDay(readingHistory, timezone);
  const firstDay = days.at(0);
  const lastDay = days.at(-1);
  if (!firstDay || !lastDay) return 0;

  const daysElapsed = daysBetweenKeys(toDateKey(firstDay.createdAt, timezone), toDateKey(lastDay.createdAt, timezone));
  return daysElapsed === 0 ? 0 : (lastDay.progress - firstDay.progress) / daysElapsed;
};

/**
 * When the book will be finished, reading on from today at the given pace (% per day).
 * Null when it is already finished or there is no pace to go by.
 */
export const estimateCompletion = (
  currentProgress: number,
  pace: number,
): { daysRemaining: number; estimatedDate: Date } | null => {
  if (pace <= 0 || currentProgress >= 100) return null;

  // The tolerance keeps a floating-point remainder (7.000000000000001) from adding a day
  const daysRemaining = Math.ceil((100 - currentProgress) / pace - 1e-9);
  return { daysRemaining, estimatedDate: addDays(startOfDay(new Date()), daysRemaining) };
};

const MAX_PROJECTED_DAYS = 14;

/**
 * The expected progress for each day after the last entry, for the graph: flat until today, then climbing to 100% on
 * the date from estimateCompletion(), or for MAX_PROJECTED_DAYS if that comes first. Empty without an estimate.
 */
export const projectProgress = (
  currentProgress: number,
  pace: number,
  lastEntryDate: Date,
): { date: Date; progress: number }[] => {
  const estimate = estimateCompletion(currentProgress, pace);
  if (!estimate) return [];

  const today = startOfDay(new Date());
  const firstOffset = isToday(lastEntryDate) ? 1 : 0;
  const lastOffset = Math.min(estimate.daysRemaining, MAX_PROJECTED_DAYS);

  return Array.from({ length: lastOffset - firstOffset + 1 }, (_, index) => {
    const daysFromToday = firstOffset + index;
    return {
      date: addDays(today, daysFromToday),
      progress: daysFromToday === estimate.daysRemaining ? 100 : currentProgress + pace * daysFromToday,
    };
  });
};

/**
 * Ensures chart data starts at 0% by prepending a synthetic baseline entry
 * if the first aggregated entry isn't already at 0%.
 * This provides accurate visual representation of the full reading journey.
 */
export function ensureZeroBaseline(
  data: ReadingProgressWithProgressSinceLast[],
): ReadingProgressWithProgressSinceLast[] {
  if (data.length === 0 || data[0].progress === 0) {
    return data;
  }

  const firstEntry = data[0];
  const syntheticEntry: ReadingProgressWithProgressSinceLast = {
    id: `synthetic-baseline-${firstEntry.bookId}`,
    bookId: firstEntry.bookId,
    userId: firstEntry.userId,
    progress: 0,
    kind: "PROGRESS",
    comments: null,
    createdAt: startOfDay(firstEntry.createdAt),
    updatedAt: startOfDay(firstEntry.createdAt),
    progressSinceLast: 0,
  };

  return [syntheticEntry, ...data];
}
