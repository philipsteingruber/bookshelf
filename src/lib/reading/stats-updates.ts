import type { PrismaClient, User } from "@/generated/prisma/client";
import type { TransactionClient } from "@/generated/prisma/internal/prismaNamespace";
import { isBookPrivate, PRIVACY_SELECT } from "@/lib/book/privacy";

import { calculateOverallStats, calculateStreakDetails, getQualifyingDays } from "./reading-stats-utils";

const parseDateKey = (dateKey: string): Date => {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

/**
 * Derives all UserStats fields from the full reading progress history and writes
 * them back in a single upsert. Supersedes the incremental update path and the
 * old recalculateUserStreaks function, ensuring both create and delete produce
 * identical, consistent results. Progress on Private Books counts toward none of
 * these stats (ADR 0003).
 */
export const recalculateAllUserStats = async (db: TransactionClient | PrismaClient, user: User): Promise<void> => {
  const allUserProgress = await db.readingProgress.findMany({
    where: { userId: user.id },
    include: {
      book: {
        select: {
          pageCount: true,
          id: true,
          title: true,
          finishedAt: true,
          ...PRIVACY_SELECT,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  const nonPrivateProgress = allUserProgress.filter((entry) => !isBookPrivate(entry.book));

  const streakDetails = calculateStreakDetails(nonPrivateProgress, user.minimumPagesForStreak, user.timezone);
  const overallStats = calculateOverallStats(nonPrivateProgress, user.timezone);
  const qualifyingDayKeys = getQualifyingDays(nonPrivateProgress, user.minimumPagesForStreak, user.timezone);
  const lastQualifyingReadingDate =
    qualifyingDayKeys.length > 0 ? parseDateKey(qualifyingDayKeys[qualifyingDayKeys.length - 1]) : null;

  const lastReadingDate =
    nonPrivateProgress.length > 0 ? nonPrivateProgress[nonPrivateProgress.length - 1].createdAt : null;

  await db.userStats.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      currentStreak: streakDetails.currentStreak,
      longestStreak: streakDetails.longestStreak,
      lastReadingDate,
      lastQualifyingReadingDate,
      totalPagesRead: overallStats.totalPagesRead,
      totalActiveDays: overallStats.activeDays,
    },
    update: {
      currentStreak: streakDetails.currentStreak,
      longestStreak: streakDetails.longestStreak,
      lastReadingDate,
      lastQualifyingReadingDate,
      totalPagesRead: overallStats.totalPagesRead,
      totalActiveDays: overallStats.activeDays,
    },
  });
};
