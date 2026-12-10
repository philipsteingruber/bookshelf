import type { Book } from "@/generated/prisma/client";
import { type FinishedBook, getYearInTimezone, isFinishedBook } from "@/lib/reading";

import { defineStat, statIfPresent, type YearInReviewSettings } from "./stat-module";
import type { YearInReviewStats } from "./stats";

export interface ReviewSeries {
  id: string;
  name: string;
}

/** A book with the fields the series rules read: whether, and when, it is a Finished Book, and its series. */
export type SeriesReviewBook = Pick<Book, "status" | "pageCount" | "finishedAt"> & { series: ReviewSeries | null };

export interface SeriesStat {
  /** Started Series, alphabetically. */
  started: string[];
  /** Completed Series, alphabetically. */
  completed: string[];
}

interface SeriesInput {
  year: number;
  books: SeriesReviewBook[];
  settings: YearInReviewSettings;
}

/** The fewest (non-private) books a series needs before it can count as a Completed Series. */
const MINIMUM_COMPLETED_SERIES_BOOKS = 2;

interface SeriesBooks {
  name: string;
  books: SeriesReviewBook[];
}

/** The given books grouped by series; books in no series are left out. */
const groupBySeries = (books: SeriesReviewBook[]): SeriesBooks[] => {
  const byId = new Map<string, SeriesBooks>();
  books.forEach((book) => {
    if (book.series == null) return;
    const group = byId.get(book.series.id) ?? { name: book.series.name, books: [] };
    group.books.push(book);
    byId.set(book.series.id, group);
  });
  return Array.from(byId.values());
};

/**
 * The year's Started Series and Completed Series. Books must already exclude Private Books, on both sides
 * of both rules: a private sibling neither blocks nor counts toward a series.
 */
export const buildSeriesStat = ({ year, books, settings }: SeriesInput): SeriesStat | undefined => {
  const { timezone, readingThreshold } = settings;
  const started: string[] = [];
  const completed: string[] = [];

  groupBySeries(books).forEach(({ name, books: seriesBooks }) => {
    const finishedYears = seriesBooks
      .filter((book): book is FinishedBook<SeriesReviewBook> => isFinishedBook(book, readingThreshold))
      .map((book) => getYearInTimezone(book.finishedAt, timezone));
    if (finishedYears.length === 0) return;

    if (Math.min(...finishedYears) === year) started.push(name);
    // A one-book series is usually a standalone filed under a series, so it never counts as completed
    const isAllFinished =
      seriesBooks.length >= MINIMUM_COMPLETED_SERIES_BOOKS && finishedYears.length === seriesBooks.length;
    if (isAllFinished && Math.max(...finishedYears) === year) completed.push(name);
  });

  if (started.length === 0 && completed.length === 0) return undefined;
  const byName = (a: string, b: string): number => a.localeCompare(b);
  return { started: started.sort(byName), completed: completed.sort(byName) };
};

export const seriesStat = defineStat({
  bookSelect: { series: { select: { id: true, name: true } } },
  testDefaults: { series: null },
  // `books` holds every non-private book, not only the year's Finished Books: the rules need each series' siblings
  build: ({ year, books, settings }): Pick<YearInReviewStats, "series"> =>
    statIfPresent("series", buildSeriesStat({ year, books, settings })),
});
