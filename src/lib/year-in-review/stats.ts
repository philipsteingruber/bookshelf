import type { BookSelect } from "@/generated/prisma/models/Book";

import { type AbandonedStat, abandonedStat } from "./abandoned";
import { type BookLengthStat, bookLengthStat } from "./book-length";
import { type BooksFinishedStat, booksFinishedStat } from "./books-finished";
import { type HighestRatedStat, highestRatedStat } from "./highest-rated";
import { type LongestStreakStat, longestStreakStat } from "./longest-streak";
import { type BusiestMonthStat, type PagesReadStat, pagesReadStat } from "./pages-read";
import { type ReadingCalendarStat, readingCalendarStat } from "./reading-calendar";
import { type SeriesStat, seriesStat } from "./series";
import { baseBookSelect, type StatBook, type StatInput } from "./stat-module";
import { type TopAuthorsStat, topAuthorsStat } from "./top-authors";
import { type TopGenresStat, topGenresStat } from "./top-genres";

/**
 * Every stat of a Year in Review, one key per slide. A stat that lacks data is left out,
 * and the Story skips its slide.
 */
export interface YearInReviewStats {
  booksFinished: BooksFinishedStat;
  pagesRead: PagesReadStat;
  /** Absent when nothing was read in the year. */
  busiestMonth?: BusiestMonthStat;
  /** Absent when there are no Finished Books. */
  bookLength?: BookLengthStat;
  /** Absent when no author has more than one Finished Book. */
  topAuthors?: TopAuthorsStat;
  /** Absent when no Finished Book has a Genre that isn't private. */
  topGenres?: TopGenresStat;
  /** Absent when no series was started or completed in the year. */
  series?: SeriesStat;
  /** Absent when no Finished Book is rated. */
  highestRated?: HighestRatedStat;
  /** Absent when the year has no qualifying reading day. */
  longestStreak?: LongestStreakStat;
  /** Absent when the year has no reading day. */
  readingCalendar?: ReadingCalendarStat;
  /** Always present: zero is celebrated rather than skipped. */
  abandoned: AbandonedStat;
}

/**
 * Every Year in Review stat module: the one list the builder (`buildYearInReview`), the loader
 * (`loadYearInReviewInput`) and the test factory (`makeReviewBook`) combine. Order here doesn't matter;
 * the Story's slide registry (`src/components/year-in-review/slides/index.tsx`) sets the slide order.
 *
 * To add a stat:
 * 1. Add its key and doc comment to `YearInReviewStats` above.
 * 2. Write `foo.ts` with a pure `buildFooStat` and `export const fooStat = defineStat({ build })`, where `build`
 *    returns `Pick<YearInReviewStats, "foo">` (use `statIfPresent` for an optional stat). If it reads book
 *    fields beyond `baseBookSelect`, also give `bookSelect` and `testDefaults` for just those fields.
 *    Test it in `foo.test.ts`.
 * 3. Add `fooStat` to this list (tsc fails until a module builds every key of `YearInReviewStats`).
 * 4. Add its slide to the Story's slide registry, and to the Summary Card if it belongs there.
 */
export const statModules = [
  booksFinishedStat,
  pagesReadStat,
  bookLengthStat,
  topAuthorsStat,
  topGenresStat,
  seriesStat,
  highestRatedStat,
  longestStreakStat,
  readingCalendarStat,
  abandonedStat,
] as const;

type StatModules = (typeof statModules)[number];

/** Every key some module builds. */
type BuiltStatKey = StatModules extends infer TModule
  ? TModule extends { build: (input: never) => infer TStats }
    ? keyof TStats
    : never
  : never;

type AssertTrue<TCheck extends true> = TCheck;

/** Compiles only when every key of `YearInReviewStats` is built by some module in `statModules`. */
export type EveryStatHasAModule = AssertTrue<
  Exclude<keyof YearInReviewStats, BuiltStatKey> extends never ? true : false
>;

type UnionToIntersection<TUnion> = (TUnion extends unknown ? (arg: TUnion) => void : never) extends (
  arg: infer TIntersection,
) => void
  ? TIntersection
  : never;

/** Every stat module's book select, merged with the fields that make a book a Finished Book. */
export type ReviewBookSelect = typeof baseBookSelect & UnionToIntersection<StatModules["bookSelect"]>;

/**
 * The book select the loader uses. The cast restates what the spread builds, which TS can't follow through
 * a reduce over a tuple; `stats.test.ts` pins the value.
 */
export const reviewBookSelect = statModules.reduce<BookSelect>(
  (select, { bookSelect }) => ({ ...select, ...bookSelect }),
  { ...baseBookSelect },
) as ReviewBookSelect;

/** A book as the Year in Review loads it: every field any stat reads. */
export type YearInReviewBook = StatBook<ReviewBookSelect>;

/** Builds every stat and combines them into one object. */
export const buildStats = (input: StatInput<YearInReviewBook>): YearInReviewStats =>
  // Each module builds only its own keys, and `EveryStatHasAModule` checks that together they build them all
  statModules.reduce<Partial<YearInReviewStats>>(
    (stats, { build }) => ({ ...stats, ...build(input) }),
    {},
  ) as YearInReviewStats;
