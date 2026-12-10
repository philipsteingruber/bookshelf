import { formatInTimeZone } from "date-fns-tz";

import type { ReadingProgressWithBook } from "@/lib/types/reading";

import { calculateOverallStats, calculateStreakDetails } from "./reading-stats-utils";

export interface ReadingStatsSettings {
  minimumPagesForStreak: number;
  timezone: string;
}

export interface ComputedReadingStats {
  currentStreak: number;
  longestStreak: number;
  /** Whether any progress was logged today, whatever the Streak Minimum. */
  isActiveToday: boolean;
  lastReadingDate: Date | null;
  totalPagesRead: number;
  totalActiveDays: number;
}

const dayKey = (date: Date, timezone: string): string => formatInTimeZone(date, timezone, "yyyy-MM-dd");

/**
 * The reader's dashboard stats (current and longest Reading Streak, total pages read, active days), derived from
 * the progress that counts toward them. The caller decides what counts: Private Books are excluded before this is
 * called (ADR 0003). `now` decides which day is today, so a streak's liveness never depends on the wall clock.
 */
export const computeReadingStats = (
  countedProgress: ReadingProgressWithBook[],
  { minimumPagesForStreak, timezone }: ReadingStatsSettings,
  now: Date,
): ComputedReadingStats => {
  const { currentStreak, longestStreak } = calculateStreakDetails(
    countedProgress,
    minimumPagesForStreak,
    timezone,
    now,
  );
  const { totalPagesRead, activeDays } = calculateOverallStats(countedProgress, timezone);

  const lastReadingDate = countedProgress.reduce<Date | null>(
    (latest, entry) => (latest === null || entry.createdAt > latest ? entry.createdAt : latest),
    null,
  );

  return {
    currentStreak,
    longestStreak,
    isActiveToday: lastReadingDate !== null && dayKey(lastReadingDate, timezone) === dayKey(now, timezone),
    lastReadingDate,
    totalPagesRead,
    totalActiveDays: activeDays,
  };
};
