import { formatInTimeZone } from "date-fns-tz";

import type { Book, ReadingProgress } from "@/generated/prisma/client";
import { calculatePagesFromProgress } from "@/lib/book";
import { getYearInTimezone } from "@/lib/reading";

import { defineStat } from "./stat-module";

export type PagesReadBook = Pick<Book, "id" | "status" | "pageCount" | "finishedAt">;
export type PagesReadProgress = Pick<ReadingProgress, "bookId" | "progress" | "createdAt">;

export interface PagesReadInput {
  year: number;
  books: PagesReadBook[];
  progress: PagesReadProgress[];
  settings: { timezone: string };
}

const MONTHS_IN_YEAR = 12;

export interface PagesReadStat {
  total: number;
}

export interface BusiestMonthStat {
  /** Calendar month, 1 (January) to 12 (December), in the reader's timezone. */
  month: number;
  pages: number;
}

export interface PagesReadStats {
  pagesRead: PagesReadStat;
  busiestMonth?: BusiestMonthStat;
}

/**
 * Pages read in each calendar month of the year (index 0 = January), in the reader's timezone.
 * Each progress entry credits the pages between it and the book's previous entry, wherever that entry
 * was logged, so a book read across two years credits each year with its own share.
 */
const calculatePagesByMonth = ({ year, books, progress, settings: { timezone } }: PagesReadInput): number[] => {
  const pageCounts = new Map(books.map((book) => [book.id, book.pageCount]));
  const previousProgressByBook = new Map<number, number>();
  const pagesByMonth: number[] = Array.from({ length: MONTHS_IN_YEAR }, () => 0);

  // Finishing a book reads it to 100%: pages left after its last logged progress count on the finish date
  const finishEntries: PagesReadProgress[] = books.flatMap((book) =>
    book.status === "READ" && book.finishedAt != null
      ? [{ bookId: book.id, progress: 100, createdAt: book.finishedAt }]
      : [],
  );

  [...progress, ...finishEntries]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .forEach((entry) => {
      const previous = previousProgressByBook.get(entry.bookId) ?? 0;
      previousProgressByBook.set(entry.bookId, entry.progress);

      if (getYearInTimezone(entry.createdAt, timezone) !== year) return;
      const pageCount = pageCounts.get(entry.bookId) ?? null;
      const monthIndex = parseInt(formatInTimeZone(entry.createdAt, timezone, "M"), 10) - 1;
      // A drop (a correction or a reset) credits nothing; reading on from the lower point credits again
      pagesByMonth[monthIndex] += Math.max(
        0,
        calculatePagesFromProgress(entry.progress, pageCount) - calculatePagesFromProgress(previous, pageCount),
      );
    });

  return pagesByMonth;
};

const buildBusiestMonthStat = (pagesByMonth: number[]): BusiestMonthStat | undefined => {
  const pages = Math.max(...pagesByMonth);
  // indexOf finds the first match, so the earliest month wins a tie
  return pages > 0 ? { month: pagesByMonth.indexOf(pages) + 1, pages } : undefined;
};

/**
 * Pages Read for one year and its busiest month. Independent of the Reading Threshold: every book with
 * progress in the year counts, whether finished, still being read or abandoned.
 */
export const buildPagesReadStats = (input: PagesReadInput): PagesReadStats => {
  const pagesByMonth = calculatePagesByMonth(input);
  const total = pagesByMonth.reduce((sum, pages) => sum + pages, 0);
  const busiestMonth = buildBusiestMonthStat(pagesByMonth);

  return busiestMonth ? { pagesRead: { total }, busiestMonth } : { pagesRead: { total } };
};

export const pagesReadStat = defineStat({
  bookSelect: {},
  build: (input): PagesReadStats => buildPagesReadStats(input),
});
