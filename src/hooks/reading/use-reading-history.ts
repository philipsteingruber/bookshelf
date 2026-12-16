import { useMemo } from "react";

import type { TRPCClientErrorLike } from "@trpc/client";

import { readingRows, transformProgressHistory } from "@/lib/reading";
import type { ReadingProgressWithProgressSinceLast } from "@/lib/types";
import { trpc } from "@/trpc/client";
import type { AppRouter } from "@/trpc/routers/_app";

interface UseReadingHistoryReturn {
  /** The book's full history, history markers (an Abandonment) included: for the history table. */
  result: ReadingProgressWithProgressSinceLast[];
  /** Logged progress only, without markers: for the graph, pace and completion estimates. */
  loggedProgress: ReadingProgressWithProgressSinceLast[];
  isPending: boolean;
  isError: boolean;
  error: TRPCClientErrorLike<AppRouter> | null;
}

export const useReadingHistory = (bookId: number): UseReadingHistoryReturn => {
  const { data, isPending, isError, error } = trpc.readingProgress.getProgressHistory.useQuery(bookId);

  const result = useMemo(() => {
    return transformProgressHistory(data?.readingProgressHistory || []);
  }, [data?.readingProgressHistory]);

  // Transformed separately so each entry's progressSinceLast is measured against logged progress only
  const loggedProgress = useMemo(() => {
    return transformProgressHistory(readingRows(data?.readingProgressHistory || []));
  }, [data?.readingProgressHistory]);

  return { result, loggedProgress, isPending, isError, error };
};
