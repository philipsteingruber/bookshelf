import type { ReadStatus } from "@/generated/prisma/enums";

/**
 * A READ book cannot be marked DNF directly: a finished book was not abandoned.
 * A mistaken READ is corrected via READ → READING → DNF. Every other move is allowed.
 */
export function isStatusTransitionAllowed(from: ReadStatus, to: ReadStatus): boolean {
  return !(from === "READ" && to === "DNF");
}
