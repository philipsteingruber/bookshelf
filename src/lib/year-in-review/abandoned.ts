import type { Book, ReadingProgress } from "@/generated/prisma/client";
import { getYearInTimezone } from "@/lib/reading";
import { isAbandonmentEntry } from "@/lib/reading/progress-kind";

import { defineStat } from "./stat-module";
import type { YearInReviewStats } from "./stats";

/** A progress entry as the abandoned stat reads it: its kind and date, and when its book was finished. */
export type AbandonedReviewProgress = Pick<ReadingProgress, "bookId" | "kind" | "createdAt"> & {
  book: Pick<Book, "finishedAt">;
};

export interface AbandonedStat {
  /** Zero is a valid stat: the Story celebrates a year with no Abandoned Books instead of skipping it. */
  count: number;
}

interface AbandonedInput {
  year: number;
  /** All of the reader's progress on books that aren't private, Abandonment entries included. */
  progress: AbandonedReviewProgress[];
  settings: { timezone: string };
}

/**
 * Counts the Abandoned Books of a year (ADR 0006): books with an Abandonment entry in the year in the reader's
 * timezone, whatever their status now. A book counts once however often it was abandoned in the year, and not
 * at all when it was finished in that same year.
 */
export const buildAbandonedStat = ({ year, progress, settings: { timezone } }: AbandonedInput): AbandonedStat => {
  const isInYear = (date: Date): boolean => getYearInTimezone(date, timezone) === year;
  const abandonedBookIds = new Set(
    progress
      .filter((entry) => isAbandonmentEntry(entry) && isInYear(entry.createdAt))
      .filter((entry) => entry.book.finishedAt == null || !isInYear(entry.book.finishedAt))
      .map((entry) => entry.bookId),
  );
  return { count: abandonedBookIds.size };
};

export const abandonedStat = defineStat({
  build: (input): Pick<YearInReviewStats, "abandoned"> => ({ abandoned: buildAbandonedStat(input) }),
});
