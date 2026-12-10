import type { ReadingProgressWithBook } from "@/lib/types/reading";

import { calculateOverallStats, calculateStreakDetails, toDateKey } from "./reading-stats-utils";

export interface ReadingStatsSettings {
  minimumPagesForStreak: number;
  timezone: string;
}

export interface ComputedReadingStats {
  currentStreak: number;
  longestStreak: number;
  /**
   * Whether any progress was logged today, regardless of the Streak Minimum. Unlike `StreakDetails.isActiveToday`,
   * which means today met the Streak Minimum.
   */
  isActiveToday: boolean;
  lastReadingDate: Date | null;
  totalPagesRead: number;
  totalActiveDays: number;
}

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
    isActiveToday: lastReadingDate !== null && toDateKey(lastReadingDate, timezone) === toDateKey(now, timezone),
    lastReadingDate,
    totalPagesRead,
    totalActiveDays: activeDays,
  };
};
