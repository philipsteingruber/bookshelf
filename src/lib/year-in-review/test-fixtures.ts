import type { PrivacyInput } from "@/lib/book/privacy";
import { createFakeReadingProgressWithBook } from "@/lib/test-utils";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

import type { baseBookSelect, StatBookFields } from "./stat-module";
import { statModules } from "./stats";
import type { YearInReviewInput, YearInReviewInputBook, YearInReviewInputProgress } from "./year-in-review";

/** Test-only factories for `buildYearInReview`, composed from each stat module's `testDefaults`. */

export const READING_THRESHOLD = 200;

/** A Finished Book of 2025, at or above `READING_THRESHOLD`. */
const finishedBookDefaults: StatBookFields<typeof baseBookSelect> = {
  id: 1,
  status: "READ",
  pageCount: 300,
  finishedAt: new Date("2025-06-15T12:00:00Z"),
};

/** A book that is not private: Automatic, with no Private Genre. */
const notPrivateDefaults: PrivacyInput = { privacyMode: "AUTOMATIC", genres: [] };

/**
 * Every module's `testDefaults`, merged. Each is checked against its own `bookSelect` by `defineStat`, so
 * together with `finishedBookDefaults` they cover `YearInReviewBook`; TS can't follow the reduce, hence the cast.
 */
const statBookDefaults = statModules.reduce<object>(
  (defaults, { testDefaults }) => ({ ...defaults, ...testDefaults }),
  {},
) as Omit<YearInReviewInputBook, keyof typeof finishedBookDefaults | keyof PrivacyInput>;

export const makeReviewBook = (overrides: Partial<YearInReviewInputBook> = {}): YearInReviewInputBook => ({
  ...finishedBookDefaults,
  ...statBookDefaults,
  ...notPrivateDefaults,
  ...overrides,
});

export const makeFinishedBooks = (
  count: number,
  overrides: Partial<YearInReviewInputBook> = {},
): YearInReviewInputBook[] =>
  Array.from({ length: count }, (_, index) => makeReviewBook({ id: index + 1, ...overrides }));

/** A progress entry on the given book, which is not private unless `book` says so. */
export const makeReviewProgress = ({
  book,
  ...overrides
}: Partial<Omit<ReadingProgressWithBook, "book">> & {
  book: ReadingProgressWithBook["book"] & Partial<PrivacyInput>;
}): YearInReviewInputProgress => {
  const { privacyMode, genres, ...progressBook } = { ...notPrivateDefaults, ...book };
  return {
    ...createFakeReadingProgressWithBook({ bookId: book.id, ...overrides, book: progressBook }),
    book: { ...progressBook, privacyMode, genres },
  };
};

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
