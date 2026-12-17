import type { ReadStatus } from "@/generated/prisma/enums";

/**
 * A READ book cannot be marked DNF directly: a finished book was not abandoned.
 * A mistaken READ is corrected via READ → READING → DNF. Every other move is allowed.
 */
export function isStatusTransitionAllowed(from: ReadStatus, to: ReadStatus): boolean {
  return !(from === "READ" && to === "DNF");
}

/**
 * Whether a book can be Restarted: only an unfinished book (DNF or Reading). A finished book would be a reread,
 * which isn't supported (ADR 0002), and a To Read or Read Next book has no progress to restart from.
 */
export function isRestartable(status: ReadStatus): boolean {
  return status === "DNF" || status === "READING";
}
