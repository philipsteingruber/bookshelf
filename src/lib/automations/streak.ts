import type { User } from "@/generated/prisma/client";
import { readingRows } from "@/lib/reading/progress-kind";
import { calculateStreakDetails } from "@/lib/reading/reading-stats-utils";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

export type AutomationStreak = {
  current: number;
  longest: number;
  lastReadingDate: string | null;
};

/**
 * The reading-status API's streak, computed from the user's full
 * ReadingProgress history. The in-app stats leave out private reading; the
 * automation APIs ignore privacy (ADR 0003), so a day
 * spent only on a Private Book still counts here. Applies the same rules as the
 * in-app streak: the user's minimum pages per day and their time zone.
 *
 * `progress` must be in chronological order (oldest first). `now` decides
 * which day is today, so the streak's liveness never depends on the wall clock.
 */
export const computeAutomationStreak = (
  progress: ReadingProgressWithBook[],
  user: Pick<User, "minimumPagesForStreak" | "timezone">,
  now: Date,
): AutomationStreak => {
  const { currentStreak, longestStreak } = calculateStreakDetails(
    progress,
    user.minimumPagesForStreak,
    user.timezone,
    now,
  );
  const lastReadingDate = readingRows(progress).at(-1)?.createdAt.toISOString() ?? null;

  return { current: currentStreak, longest: longestStreak, lastReadingDate };
};
