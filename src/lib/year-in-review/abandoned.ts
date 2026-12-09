import type { Book } from "@/generated/prisma/client";
import { getYearInTimezone } from "@/lib/reading";

import { defineStat } from "./stat-module";
import type { YearInReviewStats } from "./stats";

export type AbandonedReviewBook = Pick<Book, "status" | "dnfAt">;

export interface AbandonedStat {
  /** Zero is a valid stat: the Story celebrates a year with no Abandoned Books instead of skipping it. */
  count: number;
}

/**
 * Counts the Abandoned Books of a year: DNF books whose `dnfAt` falls in the year in the reader's
 * timezone (ADR 0001). Undated DNFs belong to no year.
 */
interface AbandonedInput {
  year: number;
  books: AbandonedReviewBook[];
  settings: { timezone: string };
}

export const buildAbandonedStat = ({ year, books, settings: { timezone } }: AbandonedInput): AbandonedStat => ({
  count: books.filter(
    (book) => book.status === "DNF" && book.dnfAt != null && getYearInTimezone(book.dnfAt, timezone) === year,
  ).length,
});

export const abandonedStat = defineStat({
  bookSelect: { dnfAt: true },
  testDefaults: { dnfAt: null },
  build: (input): Pick<YearInReviewStats, "abandoned"> => ({ abandoned: buildAbandonedStat(input) }),
});
