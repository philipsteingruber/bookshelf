import type { BookGetPayload, BookSelect } from "@/generated/prisma/models/Book";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

import type { YearInReviewStats } from "./stats";

export interface YearInReviewSettings {
  timezone: string;
  readingThreshold: number;
}

/**
 * The book fields every stat receives: what decides whether, and in which year, a book is a Finished Book.
 * A stat module selects only the fields it reads on top of these.
 */
export const baseBookSelect = { id: true, status: true, pageCount: true, finishedAt: true } as const;

/** Credited authors arrive flattened from their `BookAuthor` rows (the loader does it once for every stat). */
type FlattenAuthors<T> = T extends { authors: { author: infer TAuthor }[] }
  ? Omit<T, "authors"> & { authors: TAuthor[] }
  : T;

/** The fields a book select loads, as stats receive them. */
export type StatBookFields<TSelect extends BookSelect> = FlattenAuthors<BookGetPayload<{ select: TSelect }>>;

/** A book as a stat module with the given book select receives it. */
export type StatBook<TSelect extends BookSelect> = StatBookFields<typeof baseBookSelect & TSelect>;

/** Everything a stat module can build from. All of it is loaded once and shared by every stat. */
export interface StatInput<TBook> {
  year: number;
  /** When the review is built; the year is still in progress when `now` falls in it in the reader's timezone. */
  now: Date;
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
 * One Year in Review stat: the book fields it reads and how it builds its keys of `YearInReviewStats`.
 * An absent stat is left out (not set to undefined) so the Story skips its slide; see `statIfPresent`.
 */
export interface StatModule<TSelect extends BookSelect, TStats extends Partial<YearInReviewStats>> {
  /**
   * Book fields to load, merged with every other stat's. A relation two stats both select must use
   * the same fragment (import it), since the merge is shallow.
   */
  bookSelect: TSelect;
  /** Test-only defaults for those fields, which `makeReviewBook` composes into a full book. */
  testDefaults: StatBookFields<TSelect>;
  build: (input: StatInput<StatBook<TSelect>>) => TStats;
}

type NoBookSelect = Record<never, never>;

/**
 * Declares a stat module. A stat that reads book fields beyond `baseBookSelect` gives their `bookSelect`
 * and `testDefaults`; one that doesn't gives neither.
 */
export function defineStat<const TSelect extends BookSelect, TStats extends Partial<YearInReviewStats>>(
  definition: StatModule<TSelect, TStats>,
): StatModule<TSelect, TStats>;
export function defineStat<TStats extends Partial<YearInReviewStats>>(definition: {
  build: (input: StatInput<StatBook<NoBookSelect>>) => TStats;
}): StatModule<NoBookSelect, TStats>;
export function defineStat({
  // The overloads pair these: both given, or neither (then the select is NoBookSelect and empty is exact)
  bookSelect = {},
  testDefaults = {},
  build,
}: {
  bookSelect?: BookSelect;
  testDefaults?: object;
  build: (input: never) => Partial<YearInReviewStats>;
}): { bookSelect: BookSelect; testDefaults: object; build: (input: never) => Partial<YearInReviewStats> } {
  return { bookSelect, testDefaults, build };
}

/** The stats `YearInReviewStats` may leave out. */
type OptionalStatKey = {
  [TKey in keyof YearInReviewStats]-?: Record<never, never> extends Pick<YearInReviewStats, TKey> ? TKey : never;
}[keyof YearInReviewStats];

/** Puts an optional stat under its key, or leaves the key out when the stat is absent. */
export const statIfPresent = <TKey extends OptionalStatKey>(
  key: TKey,
  stat: YearInReviewStats[TKey] | undefined,
): Pick<YearInReviewStats, TKey> =>
  // A computed key widens to string; the key is optional in YearInReviewStats, so `{}` is a valid Pick too
  (stat === undefined ? {} : { [key]: stat }) as Pick<YearInReviewStats, TKey>;
