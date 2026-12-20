import { eachDayOfInterval } from "date-fns";

import { isBookPrivate, type PrivacyInput } from "@/lib/book/privacy";
import { getYearInTimezone, isFinishedBook, toDateKey } from "@/lib/reading";
import { creditPagesRead, type PageCreditBook, type PageCreditProgress } from "@/lib/reading/page-credits";
import { type AuthoredBook, buildTopAuthorsStat, type TopAuthorsStat } from "@/lib/year-in-review/top-authors";
import { buildTopGenresStat, type TopGenresStat } from "@/lib/year-in-review/top-genres";

import { formatDateKey, parseDateKey, type Period, type PeriodSelection, resolvePeriod } from "./period";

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

/** The longest Period, in days, charted day by day: a month at most. */
const MAX_DAILY_BARS = 31;
/** The most months a Period can touch and still be charted month by month; longer ones get a bar per year. */
const MAX_MONTHLY_BARS = 24;

export type ChartGranularity = "day" | "month" | "year";

/** A bar's key is the start of its day (YYYY-MM-DD), month (YYYY-MM) or year (YYYY). */
const KEY_LENGTH: Record<ChartGranularity, number> = {
  day: "YYYY-MM-DD".length,
  month: "YYYY-MM".length,
  year: "YYYY".length,
};

export interface PeriodChart {
  granularity: ChartGranularity;
  /** One bar per day, month or year the Period touches, in order. */
  bars: { key: string; value: number }[];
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
  /** Finished Books over the Period. Absent when there are none, or when the Period is charted day by day. */
  finishedBooksChart?: PeriodChart;
  /** Pages Read over the Period. Absent when no pages were read. */
  pagesReadChart?: PeriodChart;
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

/** Every day of the Period, and the distinct months and years it touches, as bar keys in order. */
const barKeysOf = ({ from, to }: Period): Record<ChartGranularity, string[]> => {
  const days = eachDayOfInterval({ start: parseDateKey(from), end: parseDateKey(to) }).map(formatDateKey);
  const truncated = (granularity: ChartGranularity): string[] => [
    ...new Set(days.map((day) => day.slice(0, KEY_LENGTH[granularity]))),
  ];
  return { day: days, month: truncated("month"), year: truncated("year") };
};

/** Day by day up to a month, then month by month up to two years, then year by year. */
const chartGranularityOf = (keys: Record<ChartGranularity, string[]>): ChartGranularity => {
  if (keys.day.length <= MAX_DAILY_BARS) return "day";
  return keys.month.length <= MAX_MONTHLY_BARS ? "month" : "year";
};

/** Sums each value into the bar its day (YYYY-MM-DD) falls in. */
const buildChart = (
  granularity: ChartGranularity,
  keys: string[],
  entries: { dateKey: string; value: number }[],
): PeriodChart => {
  const totals = new Map(keys.map((key) => [key, 0]));
  entries.forEach(({ dateKey, value }) => {
    const key = dateKey.slice(0, KEY_LENGTH[granularity]);
    totals.set(key, (totals.get(key) ?? 0) + value);
  });
  return { granularity, bars: keys.map((key) => ({ key, value: totals.get(key) ?? 0 })) };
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

  const periodCredits = credits.filter(({ dateKey }) => isInPeriod(dateKey, period));
  const pagesRead = periodCredits.reduce((sum, { pages }) => sum + pages, 0);

  const finished = books.flatMap((book) => {
    if (!isFinishedBook(book, readingThreshold)) return [];
    const dateKey = toDateKey(book.finishedAt, timezone);
    return isInPeriod(dateKey, period) ? [{ book, dateKey }] : [];
  });
  const finishedBooks = finished.map(({ book }) => book);

  const barKeys = barKeysOf(period);
  const granularity = chartGranularityOf(barKeys);
  const chartOf = (entries: { dateKey: string; value: number }[]): PeriodChart =>
    buildChart(granularity, barKeys[granularity], entries);

  const stats: PeriodStats = {
    period,
    booksFinished: finishedBooks.length,
    pagesRead,
    ...(pagesRead > 0 && {
      pagesReadChart: chartOf(periodCredits.map(({ dateKey, pages }) => ({ dateKey, value: pages }))),
    }),
  };
  if (finishedBooks.length === 0) return stats;

  const averageRating = averageOf(finishedBooks.flatMap(({ rating }) => (rating == null ? [] : [rating])));
  const topAuthors = buildTopAuthorsStat(finishedBooks);
  const topGenres = buildTopGenresStat(finishedBooks);
  return {
    ...stats,
    ...(averageRating !== undefined && { averageRating }),
    ...(topAuthors && { topAuthors }),
    ...(topGenres && { topGenres }),
    // A month or less is too short for Finished Books per day to say much: the Pages Read chart covers it
    ...(granularity !== "day" && {
      finishedBooksChart: chartOf(finished.map(({ dateKey }) => ({ dateKey, value: 1 }))),
    }),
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
