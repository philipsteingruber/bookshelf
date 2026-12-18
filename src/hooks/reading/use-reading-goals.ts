"use client";

import { useCallback, useEffect, useMemo } from "react";

import { toast } from "sonner";

import { READING_GOAL_DEFAULT_THRESHOLD } from "@/lib/constants";
import { buildGoalHistory, calculateReadingGoalStats, checkGoalCelebration, enrichGoalHistory } from "@/lib/reading";
import type { EnrichedGoalHistoryEntry, ReadingGoalStats } from "@/lib/types";
import { trpc } from "@/trpc/client";

/** Goal stats while the reader's year hasn't arrived from the server; the callers show a loading state. */
const EMPTY_READING_GOAL_STATS: ReadingGoalStats = {
  currentGoal: 0,
  booksReadThisYear: 0,
  pagesReadThisYear: 0,
  onPaceForBooks: 0,
  onPaceForPages: 0,
  progressPercentage: 0,
  booksRemaining: 0,
  isOnTrack: true,
  paceMessage: "",
  expectedAtThisPoint: 0,
};

interface UseReadingGoalsReturn {
  currentGoal: number;
  booksReadThisYear: number;
  pagesReadThisYear: number;
  onPaceForBooks: number;
  onPaceForPages: number;

  progressPercentage: number;
  booksRemaining: number;
  isOnTrack: boolean;
  paceMessage: string;
  pageCountThreshold: number;
  expectedAtThisPoint: number;

  goalHistory: EnrichedGoalHistoryEntry[];

  setGoal: (newGoal: number) => Promise<void>;
  isSettingGoal: boolean;
  setThreshold: (newThreshold: number) => Promise<void>;
  isSettingThreshold: boolean;

  isPending: boolean;
  isError: boolean;
}

export const useReadingGoals = ({ includePrivate }: { includePrivate: boolean }): UseReadingGoalsReturn => {
  const trpcUtils = trpc.useUtils();

  const {
    data: readingGoalData,
    isPending: fetchingReadingGoal,
    isError: isReadingGoalError,
  } = trpc.user.getReadingGoal.useQuery();
  const {
    data: readingGoalHistoryData,
    isPending: fetchingReadingGoalHistory,
    isError: isReadingGoalHistoryError,
  } = trpc.user.getReadingGoalHistory.useQuery();

  const { mutateAsync: setReadingGoalAsync, isPending: isSettingGoal } = trpc.user.setReadingGoal.useMutation({
    onSuccess: () => {
      trpcUtils.user.getReadingGoal.invalidate();
      trpcUtils.user.getReadingGoalHistory.invalidate();
      trpcUtils.user.getDashboardCharts.invalidate();
    },
  });
  const setReadingGoal = useCallback(
    async (newGoal: number): Promise<void> => {
      await setReadingGoalAsync(newGoal);
    },
    [setReadingGoalAsync],
  );

  const { mutateAsync: setThresholdAsync, isPending: isSettingThreshold } =
    trpc.user.setReadingGoalThreshold.useMutation({
      onSuccess: () => {
        trpcUtils.user.getReadingGoal.invalidate();
      },
    });
  const setThreshold = useCallback(
    async (newThreshold: number): Promise<void> => {
      await setThresholdAsync(newThreshold);
    },
    [setThresholdAsync],
  );

  const readingGoal = readingGoalData?.readingGoal?.goal ?? null;
  const defaultReadingThreshold = readingGoalData?.defaultReadingThreshold ?? READING_GOAL_DEFAULT_THRESHOLD;
  const readingGoalHistory = readingGoalHistoryData?.readingGoalHistory ?? null;

  const { data, isPending: isCalculatingYearlyStats } = trpc.user.getYearlyBookStats.useQuery({
    includePrivate,
  });
  const booksFinishedByYear = data?.booksFinishedByYear;
  const pagesReadByYear = data?.pagesReadByYear;
  // The reader's year from the server, never the browser clock; until it arrives every stat stays empty
  const yearPosition = data?.yearPosition;

  const goalHistory = useMemo(
    () =>
      buildGoalHistory({
        readingGoalHistory,
        booksFinishedByYear: booksFinishedByYear ?? [],
        pagesReadByYear: pagesReadByYear ?? [],
      }),
    [readingGoalHistory, booksFinishedByYear, pagesReadByYear],
  );

  const enrichedGoalHistory = useMemo(
    () => enrichGoalHistory(goalHistory, yearPosition ?? null),
    [goalHistory, yearPosition],
  );

  const {
    currentGoal,
    isOnTrack,
    booksReadThisYear,
    pagesReadThisYear,
    onPaceForBooks,
    onPaceForPages,
    paceMessage,
    progressPercentage,
    booksRemaining,
    expectedAtThisPoint,
  } = useMemo(
    () =>
      yearPosition
        ? calculateReadingGoalStats({
            booksFinishedByYear: booksFinishedByYear ?? [],
            pagesReadByYear: pagesReadByYear ?? [],
            readingGoal,
            yearPosition,
          })
        : EMPTY_READING_GOAL_STATS,
    [booksFinishedByYear, pagesReadByYear, readingGoal, yearPosition],
  );

  const celebrationYear = yearPosition?.year;
  const isLoadingGoalStats = fetchingReadingGoal || fetchingReadingGoalHistory || isCalculatingYearlyStats;

  // An effect because the toast and its localStorage bookkeeping sync with an external system once the goal
  // data has loaded; no user event marks the moment the goal is reached.
  useEffect(() => {
    if (celebrationYear === undefined) return;

    checkGoalCelebration({
      isLoading: isLoadingGoalStats,
      booksReadThisYear,
      currentGoal,
      year: celebrationYear,
      onCelebrate: (goal) => {
        toast.success("Congratulations!", {
          description: `You've reached your reading goal of ${goal} books!`,
          duration: 10000,
          position: "bottom-right",
        });
      },
    });
  }, [booksReadThisYear, currentGoal, celebrationYear, isLoadingGoalStats]);

  return {
    currentGoal,
    booksReadThisYear,
    pagesReadThisYear,
    onPaceForBooks,
    onPaceForPages,

    progressPercentage,
    booksRemaining,
    isOnTrack,
    expectedAtThisPoint,
    paceMessage,
    pageCountThreshold: defaultReadingThreshold,

    goalHistory: enrichedGoalHistory,

    setGoal: setReadingGoal,
    isSettingGoal,
    setThreshold,
    isSettingThreshold,

    isPending: fetchingReadingGoal || fetchingReadingGoalHistory || isCalculatingYearlyStats,
    isError: isReadingGoalError || isReadingGoalHistoryError,
  };
};
