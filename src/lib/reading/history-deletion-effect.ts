import type { ReadingProgress } from "@/generated/prisma/client";
import type { ReadingProgressKind, ReadStatus } from "@/generated/prisma/enums";

import { currentAttemptReadingRows, latestMarkerDate } from "./progress-kind";
import { stateBeforeRestart } from "./restart-undo";

/** The fields of a reading-history entry that deciding what its deletion does looks at. */
export type HistoryDeletionEntry = Pick<ReadingProgress, "id" | "kind" | "progress" | "restartedFrom" | "createdAt">;

/** The entry's book: its status and its whole history, the entry included, in any order. */
export interface HistoryDeletionEffectContext {
  bookStatus: ReadStatus;
  history: HistoryDeletionEntry[];
}

/** What deleting a reading-history entry does to its book (ADR 0006). */
export type HistoryDeletionEffect =
  /** A marker that records no reading: the book's progress and status stay as they are. */
  | { type: "keepsBook" }
  /** Logged progress remains in the current attempt: the book's progress becomes its highest. */
  | { type: "updatesProgress"; progress: number }
  /** No logged progress remains in the current attempt: progress returns to 0, and maybe the book to To Read. */
  | { type: "resetsBook"; progress: 0; status?: "TO_READ" }
  /** A Restart is undone: the book goes back to how it was before it. */
  | { type: "undoesRestart"; progress: number; status: "READING" | "DNF"; startedAt: Date | null };

type DeletionEffectRule = (entry: HistoryDeletionEntry, context: HistoryDeletionEffectContext) => HistoryDeletionEffect;

/** One rule per kind of entry; a new kind fails to compile until it has one. */
const DELETION_EFFECTS: Record<ReadingProgressKind, DeletionEffectRule> = {
  PROGRESS: (entry, { bookStatus, history }) => {
    const remaining = history.filter((other) => other.id !== entry.id);
    const attemptRows = currentAttemptReadingRows(remaining);
    if (attemptRows.length > 0) {
      return { type: "updatesProgress", progress: Math.max(...attemptRows.map((row) => row.progress)) };
    }
    // A restarted book stays Reading at the Restart's 0; a DNF or Read book keeps its status
    const backToToRead =
      latestMarkerDate(remaining, "RESTART") === null && bookStatus !== "DNF" && bookStatus !== "READ";
    return backToToRead ? { type: "resetsBook", progress: 0, status: "TO_READ" } : { type: "resetsBook", progress: 0 };
  },
  ABANDONMENT: () => ({ type: "keepsBook" }),
  // The deletion rules only allow a Restart that is the book's latest entry, so undoing it puts the book back as it
  // was before the Restart, in the status it was restarted from.
  RESTART: (entry, { history }) => ({ type: "undoesRestart", ...stateBeforeRestart(entry, history) }),
};

/**
 * What deleting `entry` does to its book. The one place this is decided: the server applies it
 * (`bookUpdateForDeletion`) and the delete dialog describes it (`describeHistoryDeletion`), so they always agree.
 */
export const historyDeletionEffect = (
  entry: HistoryDeletionEntry,
  context: HistoryDeletionEffectContext,
): HistoryDeletionEffect => DELETION_EFFECTS[entry.kind](entry, context);

/** The book fields a deletion changes, or null when it changes none. */
export const bookUpdateForDeletion = (
  effect: HistoryDeletionEffect,
): { progress: number; status?: ReadStatus; startedAt?: Date } | null => {
  switch (effect.type) {
    case "keepsBook":
      return null;
    case "updatesProgress":
      return { progress: effect.progress };
    case "resetsBook":
      return { progress: effect.progress, ...(effect.status && { status: effect.status }) };
    case "undoesRestart":
      return {
        progress: effect.progress,
        status: effect.status,
        ...(effect.startedAt && { startedAt: effect.startedAt }),
      };
  }
};

/** What the delete dialog tells the reader the deletion does to the book, or null when there's nothing to say. */
export const describeHistoryDeletion = (effect: HistoryDeletionEffect): string | null => {
  switch (effect.type) {
    case "keepsBook":
      return "The book's progress and status stay as they are.";
    case "updatesProgress":
      return null;
    case "resetsBook":
      return effect.status === "TO_READ"
        ? "This will reset progress to 0 and set status to To read."
        : "This will reset progress to 0.";
    case "undoesRestart":
      return effect.status === "DNF"
        ? `This undoes the Restart: the book goes back to DNF at ${effect.progress}%.`
        : `This undoes the Restart: the book's progress goes back to ${effect.progress}%.`;
  }
};
