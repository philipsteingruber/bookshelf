import type { ReadingProgress } from "@/generated/prisma/client";

import { creditBaselineRows, isAbandonmentEntry, isRestartEntry } from "./progress-kind";

/** The fields of a reading-history entry that undoing a Restart looks at. */
export type RestartUndoEntry = Pick<ReadingProgress, "id" | "kind" | "progress" | "restartedFrom" | "createdAt">;

/** The book as it was before a Restart: what undoing the Restart puts back. */
export interface StateBeforeRestart {
  progress: number;
  /** The status the book was restarted from. DNF keeps dating its abandonment by its latest Abandonment entry. */
  status: "READING" | "DNF";
  /** When the attempt the Restart ended began, or null when the history doesn't say. */
  startedAt: Date | null;
}

/**
 * The book as it was before `restart`, read from its history (ADR 0006). The book takes back the progress of the
 * entry before the Restart, and the status the Restart recorded it was restarted from. A DNF book's latest
 * Abandonment stays the entry that dates the abandonment, so undoing records no new one. A Restart recorded before
 * the status was stored falls back to its previous entry: DNF when that is an Abandonment, otherwise Reading.
 *
 * The Restart overwrote `startedAt`, so the start of the attempt it ended is rebuilt: the previous Restart, which
 * set `startedAt` to its own date, or else the book's earliest entry. The original start date of a first attempt
 * isn't recorded anywhere, and its first entry is the closest the history gets to it.
 *
 * `history` is the book's whole history in any order, the Restart included.
 */
export const stateBeforeRestart = (restart: RestartUndoEntry, history: RestartUndoEntry[]): StateBeforeRestart => {
  const earlier = history
    .filter((entry) => entry.id !== restart.id && entry.createdAt.getTime() < restart.createdAt.getTime())
    .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const previous = earlier.at(-1);
  const previousRestart = earlier.findLast(isRestartEntry);
  const attemptStart = previousRestart ?? earlier[0];

  const fallbackStatus = previous && isAbandonmentEntry(previous) ? "DNF" : "READING";

  return {
    progress: creditBaselineRows(earlier).at(-1)?.progress ?? 0,
    status:
      restart.restartedFrom === "DNF" || restart.restartedFrom === "READING" ? restart.restartedFrom : fallbackStatus,
    startedAt: attemptStart?.createdAt ?? null,
  };
};
