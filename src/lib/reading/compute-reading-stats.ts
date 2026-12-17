import type { Prisma } from "@/generated/prisma/client";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

import type { PageCreditBook } from "./page-credits";
import { readingRows } from "./progress-kind";
import { calculateOverallStats, calculateStreakDetails, toDateKey } from "./reading-stats-utils";

/**
 * The book fields to load with each ReadingProgress row that feeds the reading stats (the shape of
 * `ReadingProgressWithBook`). Privacy-blind: callers that leave out Private Books add `PRIVACY_SELECT` themselves.
 */
export const READING_STATS_BOOK_SELECT = {
  pageCount: true,
  id: true,
  title: true,
  finishedAt: true,
  status: true,
} as const satisfies Prisma.BookSelect;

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
  /**
   * The reader's counted books, with or without progress: a Read book is credited its unlogged pages toward the
   * total as in Pages Read, so the total agrees with the Year in Review even for a book with no progress entries.
   */
  countedBooks: PageCreditBook[] = [],
): ComputedReadingStats => {
  const { currentStreak, longestStreak } = calculateStreakDetails(
    countedProgress,
    minimumPagesForStreak,
    timezone,
    now,
  );
  const { totalPagesRead, activeDays } = calculateOverallStats(countedProgress, timezone, countedBooks);

  const lastReadingDate = readingRows(countedProgress).reduce<Date | null>(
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
