import type { BookGetPayload, BookSelect } from "@/generated/prisma/models/Book";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

export interface YearInReviewSettings {
  timezone: string;
  readingThreshold: number;
}

/**
 * The book fields every stat receives: what decides whether, and in which year, a book is a Finished Book.
 * A stat module selects only the fields it reads on top of these.
 */
export const baseBookSelect = { id: true, status: true, pageCount: true, finishedAt: true } as const;

/** A book as a stat module with the given book select receives it. */
export type StatBook<TSelect extends BookSelect> = BookGetPayload<{ select: typeof baseBookSelect & TSelect }>;

/** Everything a stat module can build from. All of it is loaded once and shared by every stat. */
export interface StatInput<TBook> {
  year: number;
  settings: YearInReviewSettings;
  /** All of the reader's books, whatever their status. */
  books: TBook[];
  /** The year's Finished Books (status READ, finished in the year, at or above the Reading Threshold). */
  finishedBooks: (TBook & { finishedAt: Date; pageCount: number })[];
  /** The year's reading goal, or null when the year has no goal row. */
  goal: number | null;
  /**
   * All of the reader's logged progress, not only the year's: earlier entries are the baseline for
   * the pages read on each day of the year, and a book read across two years needs its earlier entries.
   */
  progress: ReadingProgressWithBook[];
  /** The reader's minimum-pages-for-streak setting: a day with fewer pages read doesn't extend a streak. */
  minimumPagesForStreak: number;
}

/**
 * One Year in Review stat: the book fields it reads and how it builds its slice of the stats.
 * `build` returns an object keyed by stat name; an absent stat is left out (not set to undefined)
 * so the Story skips its slide. Annotate `build`'s return type with optional keys for such stats.
 */
export interface StatModule<TSelect extends BookSelect, TStats extends object> {
  /**
   * Book fields to load, merged with every other stat's. A relation two stats both select must use
   * the same fragment (import it), since the merge is shallow.
   */
  bookSelect: TSelect;
  build: (input: StatInput<StatBook<TSelect>>) => TStats;
}

/** Declares a stat module, inferring its select and stats types for the registry in `stats.ts`. */
export const defineStat = <const TSelect extends BookSelect, TStats extends object>(
  module: StatModule<TSelect, TStats>,
): StatModule<TSelect, TStats> => module;
