import type { ReadingProgress } from "@/generated/prisma/client";

/**
 * Whether a reading-progress entry marks an event in the book's history (an Abandonment, later a Restart)
 * rather than recording reading (ADR 0006). A marker still carries a progress value, so it is a valid
 * baseline for the entry after it, but it is never a reading day of its own.
 */
export const isHistoryMarker = (entry: Pick<ReadingProgress, "kind">): boolean => entry.kind !== "PROGRESS";
