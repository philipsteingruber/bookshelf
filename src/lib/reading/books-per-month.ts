import type { Book } from "@/generated/prisma/client";

import { isFinishedBook, toDateKey } from "./reading-stats-utils";

export interface BooksPerMonthInput {
  now: Date;
  timezone: string;
  /** The Reading Threshold a book's page count must meet to be a Finished Book, applied to both years. */
  threshold: number;
  /** Callers filter out Private Books before calling. */
  books: Pick<Book, "status" | "finishedAt" | "pageCount">[];
}

export interface BooksPerMonthEntry {
  /** 1 for January through 12 for December. */
  month: number;
  thisYear: number;
  lastYear: number;
  /** The month is still going, so its count may grow. */
  isCurrentMonth: boolean;
}

export interface BooksPerMonth {
  year: number;
  /** False when last year has no Finished Books, so the chart leaves that series out. */
  lastYearHasBooks: boolean;
  /** January first. */
  months: BooksPerMonthEntry[];
}

/**
 * Finished Books per month for the reader's current and previous year, each dated by `finishedAt` in the
 * reader's timezone. The Finished Book rule is `isFinishedBook`, the one behind the reading goal card's count.
 */
export const buildBooksPerMonth = ({ now, timezone, threshold, books }: BooksPerMonthInput): BooksPerMonth => {
  const [year, currentMonth] = toDateKey(now, timezone).split("-").map(Number);
  const thisYear = Array<number>(12).fill(0);
  const lastYear = Array<number>(12).fill(0);

  books.forEach((book) => {
    if (!isFinishedBook(book, threshold)) return;

    const [bookYear, bookMonth] = toDateKey(book.finishedAt, timezone).split("-").map(Number);
    if (bookYear === year) thisYear[bookMonth - 1] += 1;
    else if (bookYear === year - 1) lastYear[bookMonth - 1] += 1;
  });

  return {
    year,
    lastYearHasBooks: lastYear.some((count) => count > 0),
    months: thisYear.map((count, index) => ({
      month: index + 1,
      thisYear: count,
      lastYear: lastYear[index],
      isCurrentMonth: index + 1 === currentMonth,
    })),
  };
};
