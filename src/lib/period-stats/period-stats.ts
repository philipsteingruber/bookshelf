import { isBookPrivate, type PrivacyInput } from "@/lib/book/privacy";
import { getYearInTimezone, isFinishedBook, toDateKey } from "@/lib/reading";
import { creditPagesRead, type PageCreditBook, type PageCreditProgress } from "@/lib/reading/page-credits";
import { type AuthoredBook, buildTopAuthorsStat, type TopAuthorsStat } from "@/lib/year-in-review/top-authors";
import { buildTopGenresStat, type TopGenresStat } from "@/lib/year-in-review/top-genres";

import { type Period, type PeriodSelection, resolvePeriod } from "./period";

/** A book with every field a Stats page stat reads, plus its privacy. */
export type PeriodStatsBook = PageCreditBook & PrivacyInput & AuthoredBook & { rating: number | null };
export type PeriodStatsProgress = PageCreditProgress;

export interface PeriodStatsSettings {
  timezone: string;
  readingThreshold: number;
}

export interface PeriodStatsInput {
  /** All of the reader's books, Private Books included. */
  books: PeriodStatsBook[];
  /** All of the reader's progress, not only the Period's: earlier entries are the baseline for its Pages Read. */
  progress: PeriodStatsProgress[];
  selection: PeriodSelection;
  /** The Genre filter: a book matches when it has any of them. Empty means no filter. */
  genres: string[];
  now: Date;
  settings: PeriodStatsSettings;
}

/** The most months a Period can touch and still be charted month by month; longer ones get a bar per year. */
const MAX_MONTHLY_BARS = 24;

export interface FinishedBooksChart {
  granularity: "month" | "year";
  /** One bar per month (key YYYY-MM) or year (key YYYY) the Period touches, in order. */
  bars: { key: string; count: number }[];
}

export interface PeriodStats {
  period: Period;
  booksFinished: number;
  pagesRead: number;
  /** The mean rating of the rated Finished Books. Absent when none is rated. */
  averageRating?: number;
  /** Absent when no author has more than one Finished Book. */
  topAuthors?: TopAuthorsStat;
  /** Absent when no Finished Book has a Genre that isn't private. */
  topGenres?: TopGenresStat;
  /** Finished Books over the Period. Absent when there are none. */
  chart?: FinishedBooksChart;
}

/** Drops Private Books and their progress (ADR 0003), then keeps only the books the Genre filter matches. */
const selectBooks = (
  books: PeriodStatsBook[],
  progress: PeriodStatsProgress[],
  genres: string[],
): { books: PeriodStatsBook[]; progress: PeriodStatsProgress[] } => {
  const chosen = new Set(genres);
  const kept = books.filter(
    (book) => !isBookPrivate(book) && (chosen.size === 0 || book.genres.some(({ name }) => chosen.has(name))),
  );
  const keptIds = new Set(kept.map((book) => book.id));
  return { books: kept, progress: progress.filter((entry) => keptIds.has(entry.bookId)) };
};

const isInPeriod = (dateKey: string, { from, to }: Period): boolean => dateKey >= from && dateKey <= to;

/** The months (YYYY-MM) from the Period's first to its last, both included. */
const monthKeysOf = ({ from, to }: Period): string[] => {
  const monthIndex = (key: string): number => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1;
  const months: string[] = [];
  for (let index = monthIndex(from); index <= monthIndex(to); index++) {
    months.push(`${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`);
  }
  return months;
};

const yearKeysOf = ({ from, to }: Period): string[] => {
  const years: string[] = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) years.push(String(year));
  return years;
};

const buildChart = (finishedDateKeys: string[], period: Period): FinishedBooksChart => {
  const months = monthKeysOf(period);
  const granularity = months.length <= MAX_MONTHLY_BARS ? "month" : "year";
  const keys = granularity === "month" ? months : yearKeysOf(period);
  const keyLength = granularity === "month" ? "YYYY-MM".length : "YYYY".length;

  const counts = new Map(keys.map((key) => [key, 0]));
  finishedDateKeys.forEach((dateKey) => {
    const key = dateKey.slice(0, keyLength);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return { granularity, bars: keys.map((key) => ({ key, count: counts.get(key) ?? 0 })) };
};

const averageOf = (values: number[]): number | undefined =>
  values.length === 0 ? undefined : values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * The Stats page's stats for one Period and Genre filter, from plain data (no I/O). Uses the same rules as the
 * Year in Review: `isFinishedBook` for Finished Books, `creditPagesRead` for Pages Read, and its Top Authors and
 * Top Genres builders.
 */
export const buildPeriodStats = ({ selection, genres, now, settings, ...data }: PeriodStatsInput): PeriodStats => {
  const { timezone, readingThreshold } = settings;
  const { books, progress } = selectBooks(data.books, data.progress, genres);

  const credits = creditPagesRead({ books, progress }).map((credit) => ({
    ...credit,
    dateKey: toDateKey(credit.createdAt, timezone),
  }));
  const earliest = credits.reduce<string | null>(
    (first, { dateKey }) => (first === null || dateKey < first ? dateKey : first),
    null,
  );
  const period = resolvePeriod(selection, { today: toDateKey(now, timezone), earliest });

  const pagesRead = credits
    .filter(({ dateKey }) => isInPeriod(dateKey, period))
    .reduce((sum, { pages }) => sum + pages, 0);

  const finished = books.flatMap((book) => {
    if (!isFinishedBook(book, readingThreshold)) return [];
    const dateKey = toDateKey(book.finishedAt, timezone);
    return isInPeriod(dateKey, period) ? [{ book, dateKey }] : [];
  });
  const finishedBooks = finished.map(({ book }) => book);

  const stats: PeriodStats = { period, booksFinished: finishedBooks.length, pagesRead };
  if (finishedBooks.length === 0) return stats;

  const averageRating = averageOf(finishedBooks.flatMap(({ rating }) => (rating == null ? [] : [rating])));
  const topAuthors = buildTopAuthorsStat(finishedBooks);
  const topGenres = buildTopGenresStat(finishedBooks);
  return {
    ...stats,
    ...(averageRating !== undefined && { averageRating }),
    ...(topAuthors && { topAuthors }),
    ...(topGenres && { topGenres }),
    chart: buildChart(
      finished.map(({ dateKey }) => dateKey),
      period,
    ),
  };
};

export interface PastReadingYearsInput {
  books: PeriodStatsBook[];
  progress: PeriodStatsProgress[];
  now: Date;
  timezone: string;
}

/** The years before the current one with Pages Read in non-private books, newest first: the picker's year presets. */
export const listPastReadingYears = ({ books, progress, now, timezone }: PastReadingYearsInput): number[] => {
  const selected = selectBooks(books, progress, []);
  const currentYear = getYearInTimezone(now, timezone);
  const years = new Set(creditPagesRead(selected).map(({ createdAt }) => getYearInTimezone(createdAt, timezone)));
  return [...years].filter((year) => year < currentYear).sort((a, b) => b - a);
};
