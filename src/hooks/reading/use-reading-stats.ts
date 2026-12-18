import { useMemo } from "react";

import { useTimezone } from "@/hooks/ui";
import { calculateDailyStats } from "@/lib/reading";
import { trpc } from "@/trpc/client";

interface UseReadingStatsReturn {
  isPending: boolean;
  isError: boolean;
  currentStreak: number;
  longestStreak: number;
  isStreakActive: boolean;
  totalPagesRead: number;
  activeDays: number;
  pagesToday: number;
  pagesYesterday: number;
  avgPagesPerDay: number;
  pagesThisWeek: number;
  pagesLastWeek: number;
  avgPagesPerWeek: number;
}

export const useReadingStats = ({ includePrivate }: { includePrivate: boolean }): UseReadingStatsReturn => {
  const statsQuery = trpc.user.getUserStats.useQuery({ includePrivate });
  const recentProgressQuery = trpc.readingProgress.getRecentReadingProgress.useQuery({
    sinceDays: 90,
    includePrivate,
  });
  const timezone = useTimezone();

  const avgPagesPerDay = useMemo(
    () => (recentProgressQuery.data ? calculateDailyStats(recentProgressQuery.data, timezone).averagePagesPerDay : 0),
    [recentProgressQuery.data, timezone],
  );

  const avgPagesPerWeek = useMemo(() => {
    if (!statsQuery.data) return 0;
    const { totalPagesRead, totalActiveDays } = statsQuery.data;
    if (totalActiveDays === 0) return 0;
    const estimatedWeeks = Math.max(1, Math.ceil(totalActiveDays / 7));
    return Math.round(totalPagesRead / estimatedWeeks);
  }, [statsQuery.data]);

  return {
    isPending: statsQuery.isPending || recentProgressQuery.isPending,
    isError: statsQuery.isError || recentProgressQuery.isError,
    currentStreak: statsQuery.data?.currentStreak ?? 0,
    longestStreak: statsQuery.data?.longestStreak ?? 0,
    isStreakActive: statsQuery.data?.isActiveToday ?? false,
    totalPagesRead: statsQuery.data?.totalPagesRead ?? 0,
    activeDays: statsQuery.data?.totalActiveDays ?? 0,
    pagesToday: statsQuery.data?.pagesToday ?? 0,
    pagesYesterday: statsQuery.data?.pagesYesterday ?? 0,
    avgPagesPerDay: Math.round(avgPagesPerDay),
    avgPagesPerWeek,
    pagesThisWeek: statsQuery.data?.pagesThisWeek ?? 0,
    pagesLastWeek: statsQuery.data?.pagesLastWeek ?? 0,
  };
};
