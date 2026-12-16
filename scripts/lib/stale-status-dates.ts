import type { ReadStatus } from "@/generated/prisma/enums";

export interface StatusDateCandidate {
  id: number;
  title: string;
  status: ReadStatus;
  finishedAt: Date | null;
}

/**
 * finishedAt only belongs on READ books (#26); any other book that has one is stale.
 * Returns only books with something to clear.
 */
export function selectStaleStatusDates(books: StatusDateCandidate[]): StatusDateCandidate[] {
  return books.filter((book) => book.status !== "READ" && book.finishedAt !== null);
}

export interface CleanupStaleStatusDatesOptions {
  books: StatusDateCandidate[];
  apply: boolean;
  log: (line: string) => void;
  /** Clears finishedAt on the given book ids; resolves to the number of rows changed. */
  clearFinishedAt: (ids: number[]) => Promise<number>;
}

/**
 * Lists every book whose finishedAt doesn't match its status and, when `apply` is set,
 * clears those dates. Writes nothing in a dry run.
 */
export async function cleanupStaleStatusDates(options: CleanupStaleStatusDatesOptions): Promise<void> {
  const { books, apply, log, clearFinishedAt } = options;
  const stale = selectStaleStatusDates(books);

  if (stale.length === 0) {
    log("No books with a finishedAt that doesn't match their status.");
    return;
  }

  log(`\n=== Stale status dates cleanup — ${apply ? "APPLYING" : "DRY RUN"} ===\n`);
  log(`Found ${stale.length} book(s) with stale dates:\n`);
  for (const book of stale) {
    log(`  • [${book.id}] ${book.title} (${book.status}): finishedAt ${book.finishedAt?.toISOString()}`);
  }

  if (!apply) {
    log("\nDry run: nothing written. Run with --apply to clear these dates.");
    return;
  }

  const finishedAtCleared = await clearFinishedAt(stale.map((book) => book.id));

  log(`\nDone. Cleared finishedAt on ${finishedAtCleared} book(s).`);
}
