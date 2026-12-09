import type { TransactionClient } from "@/generated/prisma/internal/prismaNamespace";

import type { YearInReviewInput, YearInReviewSettings } from "./year-in-review";
import { listEligibleYears } from "./year-in-review";

/** The book fields the Year in Review builder reads. Extend it when a new stat needs more. */
const reviewBookSelect = {
  id: true,
  status: true,
  pageCount: true,
  finishedAt: true,
  title: true,
  author: true,
  coverUrl: true,
  rating: true,
} as const;

/** Just what eligibility needs: whether a book is a Finished Book, and in which year. */
const eligibilityBookSelect = { status: true, pageCount: true, finishedAt: true } as const;

interface LoadYearInReviewInputOptions {
  userId: string;
  year: number;
  settings: YearInReviewSettings;
  now?: Date;
}

/**
 * Loads everything `buildYearInReview` needs for one year, for any server caller (tRPC, the
 * Summary Card route). New stats that need more data load it here so the builder stays free of I/O.
 */
export const loadYearInReviewInput = async (
  db: TransactionClient,
  { userId, year, settings, now = new Date() }: LoadYearInReviewInputOptions,
): Promise<YearInReviewInput> => {
  const [books, progress, readingGoal] = await Promise.all([
    // All of the user's books, not only READ ones: later stats (Pages Read, Abandoned Books) need the rest.
    db.book.findMany({ where: { userId }, select: reviewBookSelect }),
    // Every year's progress, not only this one's: a book read across two years needs its earlier entries.
    db.readingProgress.findMany({ where: { userId }, select: { bookId: true, progress: true, createdAt: true } }),
    db.readingGoal.findUnique({ where: { userId_year: { userId, year } } }),
  ]);

  return { year, now, books, progress, goal: readingGoal?.goal ?? null, settings };
};

/** Loads the user's books and lists the years that have a Year in Review, most recent first. */
export const loadEligibleYears = async (
  db: TransactionClient,
  userId: string,
  settings: YearInReviewSettings,
): Promise<number[]> => {
  const books = await db.book.findMany({
    where: { userId, status: "READ", finishedAt: { not: null } },
    select: eligibilityBookSelect,
  });

  return listEligibleYears(books, settings);
};
