import type { ReadingProgress } from "@/generated/prisma/client";
import type { ReadingProgressKind, ReadStatus } from "@/generated/prisma/enums";

/** The fields of a reading-history entry that the deletion rules look at. */
export type DeletableHistoryEntry = Pick<ReadingProgress, "id" | "kind" | "createdAt">;

/** What the deletion rules know about the entry's book: its status and its whole history, in any order. */
export type HistoryDeletionContext = {
  bookStatus: ReadStatus;
  history: DeletableHistoryEntry[];
};

/** A deletion rule: the reason the entry can't be deleted, or null when it can. */
type DeletionRule = (entry: DeletableHistoryEntry, context: HistoryDeletionContext) => string | null;

const isLatestOfKind = (entry: DeletableHistoryEntry, history: DeletableHistoryEntry[]): boolean =>
  !history.some((other) => other.kind === entry.kind && other.createdAt.getTime() > entry.createdAt.getTime());

const isLatest = (entry: DeletableHistoryEntry, history: DeletableHistoryEntry[]): boolean =>
  !history.some((other) => other.createdAt.getTime() > entry.createdAt.getTime());

/**
 * One rule per kind of entry (ADR 0006); a new kind fails to compile until it has one. A rule only decides
 * whether the entry may go: what deleting it does to the book is `historyDeletionEffect`'s business.
 */
const DELETION_RULES: Record<ReadingProgressKind, DeletionRule> = {
  PROGRESS: () => null,
  // A DNF book always keeps the Abandonment that dates it; older ones can go.
  ABANDONMENT: (entry, { bookStatus, history }) =>
    bookStatus === "DNF" && isLatestOfKind(entry, history)
      ? "This book is DNF because of this abandonment. Move it off DNF before deleting it."
      : null,
  // Undoing a Restart puts the book back as it was before it, which only makes sense while nothing has happened
  // since: no entry after it, and no status change that records none (marking the book Read).
  RESTART: (entry, { bookStatus, history }) => {
    if (!isLatest(entry, history)) {
      return "Entries were added after this Restart. Delete them before undoing it.";
    }
    if (bookStatus !== "READING") {
      return "This book is no longer Reading since this Restart, so it can't be undone.";
    }
    return null;
  },
};

/** Why a reading-history entry can't be deleted, or null when it can. */
export const historyEntryDeletionRefusal = (
  entry: DeletableHistoryEntry,
  context: HistoryDeletionContext,
): string | null => DELETION_RULES[entry.kind](entry, context);
