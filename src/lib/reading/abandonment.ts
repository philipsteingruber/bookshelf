import type { ReadingProgress } from "@/generated/prisma/client";
import type { ReadStatus } from "@/generated/prisma/enums";
import type { ReadingProgressUncheckedCreateInput } from "@/generated/prisma/models/ReadingProgress";

/** The book an Abandonment entry is recorded for: its id, its owner and its progress when abandoned. */
export interface AbandonedBook {
  id: number;
  userId: string;
  progress: number;
}

/**
 * Whether a status change abandons the book (ADR 0006): it moves to DNF from any other status. Marking a DNF
 * book DNF again abandons nothing, so it keeps its original abandonment. `newStatus` is null when the status
 * doesn't change. Every path that marks a book DNF (the UI, the Calibre sync, the mark-abandoned script) uses
 * this rule, so they all agree.
 */
export const isAbandonment = (currentStatus: ReadStatus, newStatus: ReadStatus | null): boolean =>
  newStatus === "DNF" && currentStatus !== "DNF";

/**
 * When the book was last abandoned: the date of its latest Abandonment entry, or null if it was never abandoned
 * (ADR 0006). This is the abandonment the syncs treat as an override moment.
 */
export const latestAbandonmentDate = (entries: Pick<ReadingProgress, "kind" | "createdAt">[]): Date | null =>
  entries.reduce<Date | null>(
    (latest, entry) =>
      entry.kind === "ABANDONMENT" && (latest === null || entry.createdAt > latest) ? entry.createdAt : latest,
    null,
  );

/**
 * The Abandonment entry recorded when a book is abandoned: a permanent, dated event in its reading history
 * (ADR 0006). It carries the book's current progress, so it credits no pages, and is dated to the moment of
 * abandoning: the UI action, or the sync or script run that marked the book DNF (Calibre has no DNF date).
 */
export const abandonmentEntry = (
  book: AbandonedBook,
  abandonedAt: Date,
): ReadingProgressUncheckedCreateInput & { kind: "ABANDONMENT"; createdAt: Date } => ({
  bookId: book.id,
  userId: book.userId,
  progress: book.progress,
  kind: "ABANDONMENT",
  createdAt: abandonedAt,
});
