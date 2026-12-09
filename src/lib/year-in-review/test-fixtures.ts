import type { baseBookSelect, StatBookFields } from "./stat-module";
import { statModules, type YearInReviewBook } from "./stats";
import type { YearInReviewInput } from "./year-in-review";

/** Test-only factories for `buildYearInReview`, composed from each stat module's `testDefaults`. */

export const READING_THRESHOLD = 200;

/** A Finished Book of 2025, at or above `READING_THRESHOLD`. */
const finishedBookDefaults: StatBookFields<typeof baseBookSelect> = {
  id: 1,
  status: "READ",
  pageCount: 300,
  finishedAt: new Date("2025-06-15T12:00:00Z"),
};

/**
 * Every module's `testDefaults`, merged. Each is checked against its own `bookSelect` by `defineStat`, so
 * together with `finishedBookDefaults` they cover `YearInReviewBook`; TS can't follow the reduce, hence the cast.
 */
const statBookDefaults = statModules.reduce<object>(
  (defaults, { testDefaults }) => ({ ...defaults, ...testDefaults }),
  {},
) as Omit<YearInReviewBook, keyof typeof finishedBookDefaults>;

export const makeReviewBook = (overrides: Partial<YearInReviewBook> = {}): YearInReviewBook => ({
  ...finishedBookDefaults,
  ...statBookDefaults,
  ...overrides,
});

export const makeFinishedBooks = (count: number, overrides: Partial<YearInReviewBook> = {}): YearInReviewBook[] =>
  Array.from({ length: count }, (_, index) => makeReviewBook({ id: index + 1, ...overrides }));

export const makeReviewInput = (overrides: Partial<YearInReviewInput> = {}): YearInReviewInput => ({
  year: 2025,
  now: new Date("2026-03-01T12:00:00Z"),
  books: [],
  goal: null,
  settings: { timezone: "UTC", readingThreshold: READING_THRESHOLD },
  progress: [],
  minimumPagesForStreak: 0,
  ...overrides,
});
