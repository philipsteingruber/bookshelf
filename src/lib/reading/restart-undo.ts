import type { ReadingProgress } from "@/generated/prisma/client";

/** The fields of a reading-history entry that undoing a Restart looks at. */
export type RestartUndoEntry = Pick<ReadingProgress, "id" | "kind" | "progress" | "createdAt">;

/** The book as it was before a Restart: what undoing the Restart puts back. */
export interface StateBeforeRestart {
  progress: number;
  status: "READING" | "DNF";
  /** The date of the Abandonment the book returns to DNF from, or null when it stays Reading. */
  abandonedAt: Date | null;
  /** When the attempt the Restart ended began, or null when the history doesn't say. */
  startedAt: Date | null;
}

/**
 * The book as it was before `restart`, read from its history (ADR 0006). The entry before the Restart decides:
 * the book takes back its progress, and returns to DNF with that abandonment's date when it is an Abandonment,
 * so undoing records no new abandonment. Otherwise it stays Reading.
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
  const previousRestart = earlier.findLast((entry) => entry.kind === "RESTART");
  const attemptStart = previousRestart ?? earlier[0];
  const isAbandoned = previous?.kind === "ABANDONMENT";

  return {
    progress: previous?.progress ?? 0,
    status: isAbandoned ? "DNF" : "READING",
    abandonedAt: isAbandoned ? previous.createdAt : null,
    startedAt: attemptStart?.createdAt ?? null,
  };
};
