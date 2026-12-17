import type { ReadingProgress } from "@/generated/prisma/client";
import type { ReadingProgressKind, ReadStatus } from "@/generated/prisma/enums";

import { creditBaselineRows, currentAttemptReadingRows, isRestartEntry, latestRestartDate } from "./progress-kind";

/** The fields of a reading-history entry that planning its deletion looks at. */
export type HistoryDeletionEntry = Pick<ReadingProgress, "id" | "kind" | "progress" | "createdAt">;

/** The entry's book: its status and its whole history, the entry included, in any order. */
export interface HistoryDeletionContext {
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
  /** A Restart is undone: the book takes back its earlier progress and start date, and stays Reading. */
  | { type: "undoesRestart"; progress: number; startedAt: Date | null };

/** Whether an entry may be deleted: the reason it can't, or what deleting it does to its book. */
export type HistoryDeletionPlan = { refused: string } | { effect: HistoryDeletionEffect };

type DeletionPlanner = (entry: HistoryDeletionEntry, context: HistoryDeletionContext) => HistoryDeletionPlan;

const isLatestOfKind = (entry: HistoryDeletionEntry, history: HistoryDeletionEntry[]): boolean =>
  !history.some((other) => other.kind === entry.kind && other.createdAt.getTime() > entry.createdAt.getTime());

const isLatest = (entry: HistoryDeletionEntry, history: HistoryDeletionEntry[]): boolean =>
  !history.some((other) => other.createdAt.getTime() > entry.createdAt.getTime());

/**
 * The book's progress and start date before `restart`, read from its history (ADR 0006): what undoing the Restart
 * puts back. Undoing a Restart is progress-only: the book takes back the progress of the latest credit baseline
 * before the Restart (logged progress, or an earlier Restart's 0), never an Abandonment's, and stays Reading whatever
 * it was restarted from.
 *
 * The Restart overwrote `startedAt`, so the start of the attempt it ended is rebuilt: the previous Restart, which
 * set `startedAt` to its own date, or else the book's earliest entry. The original start date of a first attempt
 * isn't recorded anywhere, and its first entry is the closest the history gets to it.
 */
const stateBeforeRestart = (
  restart: HistoryDeletionEntry,
  history: HistoryDeletionEntry[],
): { progress: number; startedAt: Date | null } => {
  const earlier = history
    .filter((entry) => entry.id !== restart.id && entry.createdAt.getTime() < restart.createdAt.getTime())
    .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const previousRestart = earlier.findLast(isRestartEntry);
  const attemptStart = previousRestart ?? earlier[0];

  return {
    progress: creditBaselineRows(earlier).at(-1)?.progress ?? 0,
    startedAt: attemptStart?.createdAt ?? null,
  };
};

/** One planner per kind of entry (ADR 0006); a new kind fails to compile until it has one. */
const DELETION_PLANNERS: Record<ReadingProgressKind, DeletionPlanner> = {
  PROGRESS: (entry, { bookStatus, history }) => {
    const remaining = history.filter((other) => other.id !== entry.id);
    const attemptRows = currentAttemptReadingRows(remaining);
    if (attemptRows.length > 0) {
      return { effect: { type: "updatesProgress", progress: Math.max(...attemptRows.map((row) => row.progress)) } };
    }
    // A restarted book stays Reading at the Restart's 0; a DNF or Read book keeps its status
    const backToToRead = latestRestartDate(remaining) === null && bookStatus !== "DNF" && bookStatus !== "READ";
    return {
      effect: backToToRead
        ? { type: "resetsBook", progress: 0, status: "TO_READ" }
        : { type: "resetsBook", progress: 0 },
    };
  },
  // A DNF book always keeps the Abandonment that dates it; older ones can go. Either way the book stays as it is.
  ABANDONMENT: (entry, { bookStatus, history }) =>
    bookStatus === "DNF" && isLatestOfKind(entry, history)
      ? { refused: "This book is DNF because of this abandonment. Move it off DNF before deleting it." }
      : { effect: { type: "keepsBook" } },
  // Undoing a Restart puts the book back as it was before it, which only makes sense while nothing has happened
  // since: no entry after it, and no status change that records none (marking the book Read). The book stays
  // Reading, even if it was restarted from DNF.
  RESTART: (entry, { bookStatus, history }) => {
    if (!isLatest(entry, history)) {
      return { refused: "Entries were added after this Restart. Delete them before undoing it." };
    }
    if (bookStatus !== "READING") {
      return { refused: "This book is no longer Reading since this Restart, so it can't be undone." };
    }
    return { effect: { type: "undoesRestart", ...stateBeforeRestart(entry, history) } };
  },
};

/**
 * Whether `entry` may be deleted and, if so, what deleting it does to its book. The one place this is decided: the
 * server applies it (`bookUpdateForDeletion`), and the history table shows the delete button and describes the
 * deletion (`describeHistoryDeletion`) from it, so they always agree.
 */
export const planHistoryDeletion = (
  entry: HistoryDeletionEntry,
  context: HistoryDeletionContext,
): HistoryDeletionPlan => DELETION_PLANNERS[entry.kind](entry, context);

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
        status: "READING",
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
      return `This undoes the Restart: the book's progress goes back to ${effect.progress}% and the book stays Reading.`;
  }
};
