import type { User } from "@/generated/prisma/client";
import { calculateStreakDetails } from "@/lib/reading/reading-stats-utils";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

export type AutomationStreak = {
  current: number;
  longest: number;
  lastReadingDate: string | null;
};

/**
 * The reading-status API's streak, computed live from the user's full
 * ReadingProgress history instead of the UserStats cache. That cache leaves
 * out private reading; the automation APIs ignore privacy (ADR 0003), so a day
 * spent only on a Private Book still counts here. Applies the same rules as the
 * in-app streak: the user's minimum pages per day and their time zone.
 *
 * `progress` must be in chronological order (oldest first).
 */
export const computeAutomationStreak = (
  progress: ReadingProgressWithBook[],
  user: Pick<User, "minimumPagesForStreak" | "timezone">,
): AutomationStreak => {
  const { currentStreak, longestStreak } = calculateStreakDetails(progress, user.minimumPagesForStreak, user.timezone);
  const lastReadingDate = progress.at(-1)?.createdAt.toISOString() ?? null;

  return { current: currentStreak, longest: longestStreak, lastReadingDate };
};
