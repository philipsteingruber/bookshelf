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
  const { data, isPending, isError } = trpc.user.getUserStats.useQuery({ includePrivate });

  return {
    isPending,
    isError,
    currentStreak: data?.currentStreak ?? 0,
    longestStreak: data?.longestStreak ?? 0,
    isStreakActive: data?.isActiveToday ?? false,
    totalPagesRead: data?.totalPagesRead ?? 0,
    activeDays: data?.totalActiveDays ?? 0,
    pagesToday: data?.pagesToday ?? 0,
    pagesYesterday: data?.pagesYesterday ?? 0,
    avgPagesPerDay: Math.round(data?.averagePagesPerDay ?? 0),
    avgPagesPerWeek: Math.round(data?.pagesPerWeek ?? 0),
    pagesThisWeek: data?.pagesThisWeek ?? 0,
    pagesLastWeek: data?.pagesLastWeek ?? 0,
  };
};
