import type { ReadingProgressWithProgressSinceLast } from "@/lib/types/reading";

import { aggregateByDay } from "./chart-utils";
import { type HistoryMarkerKind, readingRows } from "./progress-kind";

/** One row of a book's reading-history table: a day's progress, or a marker (its kind says which event). */
export type ProgressHistoryRow =
  | { type: "progress"; id: string; entry: ReadingProgressWithProgressSinceLast }
  | { type: "marker"; kind: HistoryMarkerKind; id: string; createdAt: Date };

const createdAtOf = (row: ProgressHistoryRow): Date => (row.type === "progress" ? row.entry.createdAt : row.createdAt);

/**
 * The rows of a book's reading-history table, oldest first. Progress is one row per day (the day's last entry),
 * its gain measured against the previous day's row, or against zero when a Restart came in between; rows at zero
 * are left out. Markers (ADR 0006) keep their own rows, so a day's progress isn't replaced by the abandonment
 * logged after it.
 */
export const buildProgressHistoryRows = (
  history: ReadingProgressWithProgressSinceLast[],
  timezone: string,
): ProgressHistoryRow[] => {
  const progressDays = aggregateByDay(readingRows(history), timezone);
  const restartTimes = history.filter((entry) => entry.kind === "RESTART").map((entry) => entry.createdAt.getTime());

  const progressRows = progressDays.flatMap((entry, index): ProgressHistoryRow[] => {
    if (entry.progress === 0) return [];
    const previousDay = index === 0 ? null : progressDays[index - 1];
    const restartedSincePreviousDay = restartTimes.some(
      (restartTime) =>
        restartTime < entry.createdAt.getTime() &&
        (previousDay === null || restartTime > previousDay.createdAt.getTime()),
    );
    const baseline = previousDay === null || restartedSincePreviousDay ? 0 : previousDay.progress;
    return [{ type: "progress", id: entry.id, entry: { ...entry, progressSinceLast: entry.progress - baseline } }];
  });

  const markerRows = history.flatMap(({ kind, id, createdAt }): ProgressHistoryRow[] =>
    kind === "PROGRESS" ? [] : [{ type: "marker", kind, id, createdAt }],
  );

  return [...progressRows, ...markerRows].sort((a, b) => createdAtOf(a).getTime() - createdAtOf(b).getTime());
};
