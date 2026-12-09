import type { BookGetPayload, BookSelect } from "@/generated/prisma/models/Book";

import { abandonedStat } from "./abandoned";
import { bookLengthStat } from "./book-length";
import { booksFinishedStat } from "./books-finished";
import { highestRatedStat } from "./highest-rated";
import { longestStreakStat } from "./longest-streak";
import { pagesReadStat } from "./pages-read";
import { baseBookSelect, type StatInput } from "./stat-module";
import { topAuthorsStat } from "./top-authors";

/**
 * Every Year in Review stat module: the one list the builder (`buildYearInReview`) and the loader
 * (`loadYearInReviewInput`) combine. The book select, `YearInReviewBook` and `YearInReviewStats` are all
 * derived from it. Order here doesn't matter; the Story's slide registry
 * (`src/components/year-in-review/slides/index.tsx`) sets the slide order.
 *
 * To add a stat:
 * 1. Write `foo.ts` with a pure `buildFooStat` and `export const fooStat = defineStat({ bookSelect, build })`,
 *    selecting only the book fields it reads beyond `baseBookSelect`. Test it in `foo.test.ts`.
 * 2. Add `fooStat` to this list.
 * 3. If it selects book fields, give them defaults in `test-fixtures.ts` (tsc flags `makeReviewBook` until it does).
 * 4. Add its slide to the Story's slide registry, and to the Summary Card if it belongs there.
 */
export const statModules = [
  booksFinishedStat,
  pagesReadStat,
  bookLengthStat,
  topAuthorsStat,
  highestRatedStat,
  longestStreakStat,
  abandonedStat,
] as const;

type StatModules = (typeof statModules)[number];

type UnionToIntersection<U> = (U extends unknown ? (arg: U) => void : never) extends (arg: infer I) => void ? I : never;

/** Every stat module's book select, merged with the fields that make a book a Finished Book. */
type ReviewBookSelect = typeof baseBookSelect & UnionToIntersection<StatModules["bookSelect"]>;

// The cast only restates what the spread builds: the type system can't follow a reduce over a tuple
export const reviewBookSelect = statModules.reduce<BookSelect>(
  (select, { bookSelect }) => ({ ...select, ...bookSelect }),
  { ...baseBookSelect },
) as ReviewBookSelect;

/** A book as the Year in Review loads it: every field any stat reads. */
export type YearInReviewBook = BookGetPayload<{ select: ReviewBookSelect }>;

/**
 * Every stat of a Year in Review, one key per slide. A stat that lacks data is left out,
 * and the Story skips its slide.
 */
export type YearInReviewStats = UnionToIntersection<ReturnType<StatModules["build"]>>;

/** Builds every stat and combines them into one object. */
export const buildStats = (input: StatInput<YearInReviewBook>): YearInReviewStats =>
  // Each module builds its own keys, so merging them gives every stat; TS can't follow the reduce
  statModules.reduce<object>((stats, { build }) => ({ ...stats, ...build(input) }), {}) as YearInReviewStats;
