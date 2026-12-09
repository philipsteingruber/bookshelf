import type { ReadStatus } from "@/generated/prisma/enums";

/**
 * A READ book cannot be marked DNF directly: a finished book was not abandoned.
 * A mistaken READ is corrected via READ → READING → DNF. Every other move is allowed.
 */
export function isStatusTransitionAllowed(from: ReadStatus, to: ReadStatus): boolean {
  return !(from === "READ" && to === "DNF");
}

/** finishedAt only exists while a book is READ; every other status drops it. */
export function statusHasFinishedAt(status: ReadStatus): boolean {
  return status === "READ";
}

/** abandonedAt only exists while a book is DNF; every other status drops it (ADR 0001). */
export function statusHasAbandonedAt(status: ReadStatus): boolean {
  return status === "DNF";
}
