import type { TransactionClient } from "@/generated/prisma/internal/prismaNamespace";
import { notPrivateBookWhere } from "@/lib/book/privacy";

import { toReviewAuthors } from "./credited-authors";
import type { YearInReviewSettings } from "./stat-module";
import { reviewBookSelect } from "./stats";
import type { YearInReviewInput } from "./year-in-review";
import { listEligibleYears, reviewPrivacySelect } from "./year-in-review";

/** Just what eligibility needs: whether a book is a non-private Finished Book, and in which year. */
const eligibilityBookSelect = { status: true, pageCount: true, finishedAt: true, ...reviewPrivacySelect } as const;

interface LoadYearInReviewInputOptions {
  userId: string;
  year: number;
  settings: YearInReviewSettings;
  /** The reader's minimum-pages-for-streak setting. */
  minimumPagesForStreak: number;
  now?: Date;
}

/** The book fields the reading-progress helpers (streaks, pages per day) read, and the book's privacy. */
const progressBookSelect = {
  id: true,
  pageCount: true,
  title: true,
  finishedAt: true,
  status: true,
  ...reviewPrivacySelect,
} as const;

/**
 * Loads everything `buildYearInReview` needs for one year, for any server caller (tRPC, the
 * Summary Card route). Book fields come from the stat modules' selects; a stat that needs another kind of
 * data (not a book field) has it loaded here, so the builder stays free of I/O.
 */
export const loadYearInReviewInput = async (
  db: TransactionClient,
  { userId, year, settings, minimumPagesForStreak, now = new Date() }: LoadYearInReviewInputOptions,
): Promise<YearInReviewInput> => {
  const [books, readingGoal, progress] = await Promise.all([
    // All of the user's books, not only READ ones: some stats (Pages Read, Abandoned Books) need the rest.
    // The select merges every stat module's book fields (see stats.ts), plus the privacy the builder
    // reads to drop Private Books. They are loaded, not filtered out here, so the builder owns the rule.
    db.book.findMany({ where: { userId }, select: { ...reviewBookSelect, ...reviewPrivacySelect } }),
    db.readingGoal.findUnique({ where: { userId_year: { userId, year } } }),
    // All progress, not only the year's: an earlier entry is the baseline for a day's pages (streaks),
    // and a book read across two years needs its earlier entries (Pages Read).
    db.readingProgress.findMany({
      where: { userId },
      include: { book: { select: progressBookSelect } },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return {
    year,
    now,
    // Flattened once here so every stat that reads authors gets ReviewAuthor[]
    books: books.map(({ authors, ...book }) => ({ ...book, authors: toReviewAuthors(authors) })),
    goal: readingGoal?.goal ?? null,
    settings,
    progress,
    minimumPagesForStreak,
  };
};

/** Loads the user's books and lists the years that have a Year in Review, most recent first. */
export const loadEligibleYears = async (
  db: TransactionClient,
  userId: string,
  settings: YearInReviewSettings,
): Promise<number[]> => {
  const books = await db.book.findMany({
    // Only narrows the rows fetched: isFinishedBook and isBookPrivate (via listEligibleYears) are the source of truth.
    where: { userId, status: "READ", finishedAt: { not: null }, AND: [notPrivateBookWhere] },
    select: eligibilityBookSelect,
  });

  return listEligibleYears(books, settings);
};
