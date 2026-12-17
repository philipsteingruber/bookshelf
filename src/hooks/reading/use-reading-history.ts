import { useMemo } from "react";

import type { TRPCClientErrorLike } from "@trpc/client";

import { currentAttemptReadingRows, transformProgressHistory } from "@/lib/reading";
import type { ReadingProgressWithProgressSinceLast } from "@/lib/types";
import { trpc } from "@/trpc/client";
import type { AppRouter } from "@/trpc/routers/_app";

interface UseReadingHistoryReturn {
  /** The book's full history, history markers (an Abandonment) included: for the history table. */
  result: ReadingProgressWithProgressSinceLast[];
  /**
   * The current attempt's logged progress: since the latest Restart, without markers. For the graph, pace and
   * completion estimate, which describe the reading going on now (ADR 0006).
   */
  attemptProgress: ReadingProgressWithProgressSinceLast[];
  isPending: boolean;
  isError: boolean;
  error: TRPCClientErrorLike<AppRouter> | null;
}

export const useReadingHistory = (bookId: number): UseReadingHistoryReturn => {
  const { data, isPending, isError, error } = trpc.readingProgress.getProgressHistory.useQuery(bookId);

  const result = useMemo(() => {
    return transformProgressHistory(data?.readingProgressHistory || []);
  }, [data?.readingProgressHistory]);

  // Transformed separately so each entry's progressSinceLast is measured within the current attempt only
  const attemptProgress = useMemo(() => {
    return transformProgressHistory(currentAttemptReadingRows(data?.readingProgressHistory || []));
  }, [data?.readingProgressHistory]);

  return { result, attemptProgress, isPending, isError, error };
};
