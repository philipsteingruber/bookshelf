import type { PrismaClient } from "@/generated/prisma/client";
import { READING_ROW_WHERE } from "@/lib/reading/progress-kind";

export type ProgressBeforeBook = {
  id: number;
  resetAt: Date | null;
  // createdAt of the book's latest Restart entry, if it was ever restarted (ADR 0006).
  restartedAt: Date | null;
  // createdAt of the book's most-recent ReadingProgress row, if it has any.
  latestProgressAt: Date | undefined;
};

/**
 * Progress as it stood at `cutoff`, for the "read recently" (last 24h or since midnight) split of
 * Nucleus's progress bars — or null when the book has no activity since
 * `cutoff` and so nothing recent to split out.
 *
 * Anchored to the newest row *older than the cutoff*, not to the
 * second-most-recent row: that only meant "24h ago" while the syncs ran
 * once a night. Since they went hourly (2026-10-03) a single evening can
 * leave several rows, and the second-most-recent one is about an hour old.
 *
 * Rows from before the book's latest reset or Restart, whichever is newer,
 * belong to an earlier attempt, so they're never the anchor — otherwise a
 * book restarted today would show all of today's reading as old.
 * No qualifying row means everything logged in this attempt falls inside the
 * window, so the whole current progress counts as recent (0).
 */
export const getProgressBefore = async (
  db: PrismaClient,
  book: ProgressBeforeBook,
  cutoff: Date,
): Promise<number | null> => {
  if (book.latestProgressAt === undefined || book.latestProgressAt < cutoff) return null;

  const boundary = newestOf(book.resetAt, book.restartedAt);

  const anchor = await db.readingProgress.findFirst({
    where: {
      bookId: book.id,
      createdAt: { lt: cutoff, ...(boundary ? { gte: boundary } : {}) },
      ...READING_ROW_WHERE,
    },
    orderBy: { createdAt: "desc" },
    select: { progress: true },
  });

  return anchor?.progress ?? 0;
};

const newestOf = (a: Date | null, b: Date | null): Date | undefined => {
  if (a === null) return b ?? undefined;
  if (b === null) return a;
  return a > b ? a : b;
};
