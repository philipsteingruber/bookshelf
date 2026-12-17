import type { PrismaClient } from "@/generated/prisma/client";
import { newestDate } from "@/lib/common/newest-date";
import { READING_ROW_WHERE } from "@/lib/reading/progress-kind";

export type ProgressBeforeBook = {
  id: number;
  resetAt: Date | null;
  // createdAt of the book's latest Restart entry, if it was ever restarted (ADR 0006).
  restartedAt: Date | null;
  // createdAt of the book's most-recent ReadingProgress row, if it has any.
  latestProgressAt: Date | undefined;
};

/** The span of `createdAt` a row must fall in to anchor progressBefore: before `lt`, and from `gte` when set. */
export type ProgressBeforeWindow = { lt: Date; gte?: Date };

/**
 * Where the anchor row for progressBefore may lie, or null when the book has no activity since `cutoff` and so
 * nothing recent to split out.
 *
 * The anchor is the newest row *older than the cutoff*, not the second-most-recent row: that only meant "24h ago"
 * while the syncs ran once a night. Since they went hourly (2026-10-03) a single evening can leave several rows,
 * and the second-most-recent one is about an hour old.
 *
 * Rows from before the book's latest reset or Restart, whichever is newer, belong to an earlier attempt, so they're
 * never the anchor — otherwise a book restarted today would show all of today's reading as old.
 */
export const progressBeforeWindow = (
  book: Omit<ProgressBeforeBook, "id">,
  cutoff: Date,
): ProgressBeforeWindow | null => {
  if (book.latestProgressAt === undefined || book.latestProgressAt < cutoff) return null;

  const boundary = newestDate(book.resetAt, book.restartedAt);
  return boundary ? { lt: cutoff, gte: boundary } : { lt: cutoff };
};

/**
 * Progress as it stood at `cutoff`, for the "read recently" (last 24h or since midnight) split of
 * Nucleus's progress bars — or null when the book has no activity since
 * `cutoff` and so nothing recent to split out. The anchor row is the newest
 * logged progress inside `progressBeforeWindow`.
 *
 * No qualifying row means everything logged in this attempt falls inside the
 * window, so the whole current progress counts as recent (0).
 */
export const getProgressBefore = async (
  db: PrismaClient,
  book: ProgressBeforeBook,
  cutoff: Date,
): Promise<number | null> => {
  const window = progressBeforeWindow(book, cutoff);
  if (window === null) return null;

  const anchor = await db.readingProgress.findFirst({
    where: { bookId: book.id, createdAt: window, ...READING_ROW_WHERE },
    orderBy: { createdAt: "desc" },
    select: { progress: true },
  });

  return anchor?.progress ?? 0;
};
