import type { Book, ReadingProgress } from "@/generated/prisma/client";
import { calculatePagesFromProgress } from "@/lib/book";
import type { PagesReadByYear } from "@/lib/types/goals";

import { getYearInTimezone, toDateKey } from "./reading-stats-utils";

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

      const date = toDateKey(entry.createdAt, timezone);
      const day = daysByDate.get(date) ?? { date, pages: 0, pagesByBook: {} };
      day.pages += pages;
      day.pagesByBook[entry.bookId] = (day.pagesByBook[entry.bookId] ?? 0) + pages;
      daysByDate.set(date, day);
    });

  return [...daysByDate.values()];
};

/**
 * A year's Pages Read: the sum of its Reading Calendar days. Every Pages Read total (the Reading Calendar,
 * the Year in Review and the reading goal stats) goes through here, so they can never disagree.
 */
export const sumPagesRead = (days: Pick<ReadingCalendarDay, "pages">[]): number =>
  days.reduce((sum, day) => sum + day.pages, 0);

export interface PagesReadByYearInput {
  /** The current time; the current year is taken from it in the reader's timezone and always reported. */
  now: Date;
  timezone: string;
  books: ReadingCalendarBook[];
  /** All of the reader's progress on those books. */
  progress: ReadingCalendarProgress[];
}

/**
 * Pages Read for every year with reading in it, plus the current year, newest first. Each year is the sum
 * of its Reading Calendar days, so it always equals that year's Reading Calendar total.
 * Callers filter out Private Books before calling.
 */
export const calculatePagesReadByYear = ({
  now,
  timezone,
  books,
  progress,
}: PagesReadByYearInput): PagesReadByYear[] => {
  const finishDates = books.flatMap((book) =>
    book.status === "READ" && book.finishedAt != null ? [book.finishedAt] : [],
  );
  const years = new Set([
    getYearInTimezone(now, timezone),
    ...[...progress.map((entry) => entry.createdAt), ...finishDates].map((date) => getYearInTimezone(date, timezone)),
  ]);

  return [...years]
    .sort((a, b) => b - a)
    .map((year) => ({
      year,
      pages: sumPagesRead(buildReadingCalendarDays({ year, timezone, books, progress })),
    }));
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

/** A Reading Calendar day with reading on it and its shade, as every Reading Calendar grid draws it. */
export interface ReadingCalendarShadedDay {
  /** YYYY-MM-DD in the reader's timezone. */
  date: string;
  /** The day's Pages Read across every book. */
  pages: number;
  level: ReadingCalendarLevel;
}

/**
 * Adds each day's shade level, relative to the reader's own year. The cut points are the lower quartile,
 * median and upper quartile of the reading days' pages: a reading day starts at level 1 and takes one level
 * more for each cut point its pages are strictly greater than, so a day equal to a cut point stays below it.
 * Days whose pages equal the year's most are level 4 whatever the cut points, so a year where every reading
 * day has the same pages shades them all darkest. Days without reading get level 0.
 */
export const withReadingCalendarLevels = <T extends { pages: number }>(
  days: T[],
): (T & { level: ReadingCalendarLevel })[] => {
  const sorted = days
    .map((day) => day.pages)
    .filter((pages) => pages > 0)
    .sort((a, b) => a - b);
  if (sorted.length === 0) return days.map((day) => ({ ...day, level: 0 }));

  const [lowerQuartile, median, upperQuartile] = [0.25, 0.5, 0.75].map((q) => quantile(sorted, q));
  const busiest = sorted[sorted.length - 1];

  const levelOf = (pages: number): ReadingCalendarLevel => {
    if (pages <= 0) return 0;
    if (pages >= busiest || pages > upperQuartile) return 4;
    if (pages > median) return 3;
    if (pages > lowerQuartile) return 2;
    return 1;
  };

  return days.map((day) => ({ ...day, level: levelOf(day.pages) }));
};

export interface CurrentYearReadingCalendarInput {
  /** The current time; the year and today are taken from it in the reader's timezone. */
  now: Date;
  timezone: string;
  /** The reader's non-private books; titles name the books read on each day. */
  books: (ReadingCalendarBook & { title: string })[];
  /** All of the reader's progress on those books, not only this year's. */
  progress: ReadingCalendarProgress[];
}

/** A book read on a Reading Calendar day, with the pages read in it that day. */
export interface ReadingCalendarDayBook {
  id: number;
  title: string;
  pages: number;
}

export interface CurrentYearReadingCalendar {
  year: number;
  /** Today as YYYY-MM-DD in the reader's timezone; later days of the year have not come yet. */
  today: string;
  days: (ReadingCalendarShadedDay & { books: ReadingCalendarDayBook[] })[];
}

/** The current year's Reading Calendar in the reader's timezone: each reading day, its shade and its books. */
export const buildCurrentYearReadingCalendar = ({
  now,
  timezone,
  books,
  progress,
}: CurrentYearReadingCalendarInput): CurrentYearReadingCalendar => {
  const year = getYearInTimezone(now, timezone);
  const titles = new Map(books.map((book) => [book.id, book.title]));
  const days = withReadingCalendarLevels(buildReadingCalendarDays({ year, timezone, books, progress }));

  return {
    year,
    today: toDateKey(now, timezone),
    days: days.map(({ date, pages, level, pagesByBook }) => ({
      date,
      pages,
      level,
      books: Object.entries(pagesByBook).map(([bookId, bookPages]) => {
        const title = titles.get(Number(bookId));
        // A deliberate invariant, not input validation: only books passed in can credit pages, so a missing
        // title is a bug here. It surfaces from the router as an internal error rather than an untitled book.
        if (title === undefined) throw new Error(`Reading Calendar day ${date} credits unknown book ${bookId}`);
        return { id: Number(bookId), title, pages: bookPages };
      }),
    })),
  };
};
