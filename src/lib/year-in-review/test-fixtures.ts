import type { BookGetPayload, BookSelect } from "@/generated/prisma/models/Book";

import type { abandonedStat } from "./abandoned";
import type { bookLengthStat } from "./book-length";
import type { highestRatedStat } from "./highest-rated";
import type { baseBookSelect } from "./stat-module";
import type { topAuthorsStat } from "./top-authors";
import type { YearInReviewBook, YearInReviewInput } from "./year-in-review";

/** Test-only factories for `buildYearInReview`, composed from each stat's default book fields. */

export const READING_THRESHOLD = 200;

/** The book fields a stat module selects, beyond `baseBookSelect`. */
type OwnBookFields<TModule extends { bookSelect: BookSelect }> = BookGetPayload<{ select: TModule["bookSelect"] }>;

/** A Finished Book of 2025, at or above `READING_THRESHOLD`. */
const finishedBookDefaults: BookGetPayload<{ select: typeof baseBookSelect }> = {
  id: 1,
  status: "READ",
  pageCount: 300,
  finishedAt: new Date("2025-06-15T12:00:00Z"),
};

const creditedAuthorDefaults = [{ author: { id: "author-1", name: "Le Guin" } }];

// One entry per stat that selects book fields. A new stat adds its own; tsc flags makeReviewBook when one is missing.
const bookLengthDefaults: OwnBookFields<typeof bookLengthStat> = { title: "A Book", authors: creditedAuthorDefaults };
const topAuthorsDefaults: OwnBookFields<typeof topAuthorsStat> = { authors: creditedAuthorDefaults };
const highestRatedDefaults: OwnBookFields<typeof highestRatedStat> = {
  title: "A Book",
  author: "Le Guin",
  coverUrl: null,
  rating: null,
};
const abandonedDefaults: OwnBookFields<typeof abandonedStat> = { dnfAt: null };

export const makeReviewBook = (overrides: Partial<YearInReviewBook> = {}): YearInReviewBook => ({
  ...finishedBookDefaults,
  ...bookLengthDefaults,
  ...topAuthorsDefaults,
  ...highestRatedDefaults,
  ...abandonedDefaults,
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
