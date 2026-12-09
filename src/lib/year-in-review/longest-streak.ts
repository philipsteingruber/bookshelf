import { findLongestStreakRun, getQualifyingDays, type StreakRun } from "@/lib/reading";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

import { defineStat, statIfPresent } from "./stat-module";
import type { YearInReviewStats } from "./stats";

/** The year's longest run of consecutive qualifying reading days; `start`/`end` are date keys (YYYY-MM-DD). */
export type LongestStreakStat = StreakRun;

interface LongestStreakInput {
  year: number;
  /** All of the reader's progress, including earlier years. */
  progress: ReadingProgressWithBook[];
  minimumPagesForStreak: number;
  settings: { timezone: string };
}

/**
 * The longest streak within the year, from progress rather than the stored all-time streak stats,
 * using the same qualifying-day rule as the dashboard streak. Absent when the year has no qualifying day.
 */
export const buildLongestStreakStat = ({
  year,
  progress,
  minimumPagesForStreak,
  settings,
}: LongestStreakInput): LongestStreakStat | undefined => {
  // Qualifying days come from all progress, so each day's pages are measured against the entry before it,
  // even one from the previous year; only then are they clipped to the year.
  const qualifyingDays = getQualifyingDays(progress, minimumPagesForStreak, settings.timezone);
  const daysInYear = qualifyingDays.filter((dateKey) => dateKey.startsWith(`${year}-`));
  return findLongestStreakRun(daysInYear) ?? undefined;
};

export const longestStreakStat = defineStat({
  build: (input): Pick<YearInReviewStats, "longestStreak"> =>
    statIfPresent("longestStreak", buildLongestStreakStat(input)),
});
