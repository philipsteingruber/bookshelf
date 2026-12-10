import type { Book } from "@/generated/prisma/client";
import { getYearInTimezone } from "@/lib/reading";

import { defineStat, statIfPresent, type YearInReviewSettings } from "./stat-module";
import type { YearInReviewStats } from "./stats";

export interface ReviewSeries {
  id: string;
  name: string;
}

/** A book with the fields the series rules read: whether, and when, it was read, and its series. */
export type SeriesReviewBook = Pick<Book, "status" | "finishedAt"> & { series: ReviewSeries | null };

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

type ReadSeriesBook = SeriesReviewBook & { finishedAt: Date };

/**
 * A READ book with a finish date, of any length. Unlike the other stats, the series rules ignore the Reading
 * Threshold: a short series entry such as a novella must not block a series from completing.
 */
const isReadSeriesBook = (book: SeriesReviewBook): book is ReadSeriesBook =>
  book.status === "READ" && book.finishedAt != null;

/**
 * The year's Started Series and Completed Series. Books must already exclude Private Books, on both sides
 * of both rules: a private sibling neither blocks nor counts toward a series.
 */
export const buildSeriesStat = ({ year, books, settings }: SeriesInput): SeriesStat | undefined => {
  const { timezone } = settings;
  const started: string[] = [];
  const completed: string[] = [];

  groupBySeries(books).forEach(({ name, books: seriesBooks }) => {
    const readYears = seriesBooks
      .filter((book): book is ReadSeriesBook => isReadSeriesBook(book))
      .map((book) => getYearInTimezone(book.finishedAt, timezone));
    if (readYears.length === 0) return;

    if (Math.min(...readYears) === year) started.push(name);
    // A one-book series is usually a standalone filed under a series, so it never counts as completed
    const isAllRead = seriesBooks.length >= MINIMUM_COMPLETED_SERIES_BOOKS && readYears.length === seriesBooks.length;
    if (isAllRead && Math.max(...readYears) === year) completed.push(name);
  });

  if (started.length === 0 && completed.length === 0) return undefined;
  const byName = (a: string, b: string): number => a.localeCompare(b);
  return { started: started.sort(byName), completed: completed.sort(byName) };
};

export const seriesStat = defineStat({
  bookSelect: { series: { select: { id: true, name: true } } },
  testDefaults: { series: null },
  // `books` holds every non-private book, not only the year's Finished Books: the rules need each series' siblings,
  // including READ books below the Reading Threshold
  build: ({ year, books, settings }): Pick<YearInReviewStats, "series"> =>
    statIfPresent("series", buildSeriesStat({ year, books, settings })),
});
