import { formatInTimeZone } from "date-fns-tz";

import type { Book, ReadingProgress } from "@/generated/prisma/client";
import { calculatePagesFromProgress } from "@/lib/book";

import { getYearInTimezone } from "./reading-stats-utils";

export type ReadingCalendarBook = Pick<Book, "id" | "status" | "pageCount" | "finishedAt">;
export type ReadingCalendarProgress = Pick<ReadingProgress, "bookId" | "progress" | "createdAt">;

export interface ReadingCalendarInput {
  year: number;
  timezone: string;
  books: ReadingCalendarBook[];
  progress: ReadingCalendarProgress[];
}

/** One day of a Reading Calendar that has reading on it. */
export interface ReadingCalendarDay {
  /** YYYY-MM-DD in the reader's timezone. */
  date: string;
  /** The day's Pages Read across every book. */
  pages: number;
  /** Pages Read per book on the day, keyed by book id; only books that credited pages appear. */
  pagesByBook: Record<number, number>;
}

/**
 * The days of a year with Pages Read on them, in date order, in the reader's timezone.
 * Each progress entry credits the pages since the same book's previous entry, wherever that entry was
 * logged, so `progress` must hold all of the reader's progress, not only the year's: a book read across
 * two years credits each year with its own share. A READ book's unlogged pages count on its finish day.
 * Callers filter out Private Books before calling.
 */
export const buildReadingCalendarDays = ({
  year,
  timezone,
  books,
  progress,
}: ReadingCalendarInput): ReadingCalendarDay[] => {
  const pageCounts = new Map(books.map((book) => [book.id, book.pageCount]));
  const previousProgressByBook = new Map<number, number>();
  const daysByDate = new Map<string, ReadingCalendarDay>();

  // Finishing a book reads it to 100%: pages left after its last logged progress count on the finish date
  const finishEntries: ReadingCalendarProgress[] = books.flatMap((book) =>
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
      // A drop (a correction or a reset) credits nothing; reading on from the lower point credits again
      const pages = Math.max(
        0,
        calculatePagesFromProgress(entry.progress, pageCount) - calculatePagesFromProgress(previous, pageCount),
      );
      if (pages === 0) return;

      const date = formatInTimeZone(entry.createdAt, timezone, "yyyy-MM-dd");
      const day = daysByDate.get(date) ?? { date, pages: 0, pagesByBook: {} };
      day.pages += pages;
      day.pagesByBook[entry.bookId] = (day.pagesByBook[entry.bookId] ?? 0) + pages;
      daysByDate.set(date, day);
    });

  return [...daysByDate.values()];
};

/** A day's shade: 0 for no reading, then 1 (least) to 4 (most) relative to the year's other reading days. */
export type ReadingCalendarLevel = 0 | 1 | 2 | 3 | 4;

/** The value at fraction `q` of sorted `values`, interpolating linearly between neighbours. */
const quantile = (sorted: number[], q: number): number => {
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
};

/**
 * Adds each day's shade level. The cut points are the quartiles of the reading days' pages, so the shading
 * is relative to the reader's own year. A day at or above a cut point takes the higher level, so the busiest
 * day is always the darkest, even when it is the year's only reading day. Days without reading get level 0.
 */
export const withReadingCalendarLevels = <T extends { pages: number }>(
  days: T[],
): (T & { level: ReadingCalendarLevel })[] => {
  const sorted = days
    .map((day) => day.pages)
    .filter((pages) => pages > 0)
    .sort((a, b) => a - b);
  const cuts = sorted.length === 0 ? [] : [0.25, 0.5, 0.75].map((q) => quantile(sorted, q));

  return days.map((day) => {
    const level = day.pages > 0 ? 1 + cuts.filter((cut) => day.pages >= cut).length : 0;
    return { ...day, level: level as ReadingCalendarLevel };
  });
};
