import type { ReadingProgress } from "@/generated/prisma/client";
import type { ReadingProgressKind } from "@/generated/prisma/enums";
import type { ReadingProgressWhereInput } from "@/generated/prisma/models/ReadingProgress";
import { newestDate } from "@/lib/common/newest-date";

/** The kinds of entry that mark an event in a book's history rather than record reading. */
export type HistoryMarkerKind = Exclude<ReadingProgressKind, "PROGRESS">;

/**
 * Whether a reading-progress entry marks an event in the book's history (an Abandonment or a Restart) rather than
 * recording reading (ADR 0006). Markers show in the book's history table; they are never reading activity: no
 * reading day, no page credit, no "last read" date.
 */
export const isHistoryMarker = (entry: Pick<ReadingProgress, "kind">): boolean => entry.kind !== "PROGRESS";

/** Whether a reading-progress entry records reading: the opposite of `isHistoryMarker`. */
export const isReadingRow = (entry: Pick<ReadingProgress, "kind">): boolean => !isHistoryMarker(entry);

/** The entries that record reading, in their original order. */
export const readingRows = <TEntry extends Pick<ReadingProgress, "kind">>(entries: TEntry[]): TEntry[] =>
  entries.filter(isReadingRow);

/** Prisma filter for entries that record reading: the database side of `isReadingRow`. */
export const READING_ROW_WHERE = { kind: "PROGRESS" } as const satisfies ReadingProgressWhereInput;

/**
 * Whether a reading-progress entry sets the progress the book's next reading is credited from: every reading row,
 * and a Restart, which brings progress back to 0 so pages read again after it count again. A Restart is still no
 * reading activity: it credits nothing itself (a drop) and makes no reading day. An Abandonment is no baseline,
 * so a stale one can't hide or invent pages.
 */
export const isCreditBaseline = (entry: Pick<ReadingProgress, "kind">): boolean => entry.kind !== "ABANDONMENT";

/** The entries page credit is measured along (reading rows and Restarts), in their original order. */
export const creditBaselineRows = <TEntry extends Pick<ReadingProgress, "kind">>(entries: TEntry[]): TEntry[] =>
  entries.filter(isCreditBaseline);

/**
 * The date of the newest marker of `kind` among a book's entries, or null when it has none (ADR 0006). The latest
 * Abandonment dates the book's abandonment; the latest Restart is the boundary of its current attempt. The syncs
 * and the automations treat both as override moments, like the To Read reset.
 */
export const latestMarkerDate = (
  entries: Pick<ReadingProgress, "kind" | "createdAt">[],
  kind: HistoryMarkerKind,
): Date | null => newestDate(...entries.filter((entry) => entry.kind === kind).map((entry) => entry.createdAt));

/**
 * The reading rows of a book's current attempt: those logged after its latest Restart, or all of them when it was
 * never restarted (ADR 0006). The book's progress, the book page's graph, pace and completion estimate, and whether
 * deleting an entry resets the book all read this attempt only. In their original order.
 */
export const currentAttemptReadingRows = <TEntry extends Pick<ReadingProgress, "kind" | "createdAt">>(
  entries: TEntry[],
): TEntry[] => {
  const restartedAt = latestMarkerDate(entries, "RESTART");
  return readingRows(entries).filter((entry) => restartedAt === null || entry.createdAt > restartedAt);
};

/**
 * Prisma relation query for a book's history markers (Abandonments and Restarts), as the syncs' override gates
 * need them; read the result with `latestMarkerDate`.
 */
export const HISTORY_MARKER_DATES_QUERY = {
  where: { kind: { in: ["ABANDONMENT", "RESTART"] } },
  select: { kind: true, createdAt: true },
} satisfies { where: ReadingProgressWhereInput; select: { kind: true; createdAt: true } };

/**
 * Prisma filter for the entries a reset to To Read or Read Next erases: logged progress and Restarts. Abandonments
 * stay, so a reset never takes an abandonment out of the year it happened in (ADR 0006).
 */
export const RESET_ERASED_WHERE = {
  kind: { in: ["PROGRESS", "RESTART"] },
} satisfies ReadingProgressWhereInput;

/** Prisma filter for the entries page credit is measured along: the database side of `isCreditBaseline`. */
export const CREDIT_BASELINE_WHERE = {
  kind: { in: ["PROGRESS", "RESTART"] },
} satisfies ReadingProgressWhereInput;
