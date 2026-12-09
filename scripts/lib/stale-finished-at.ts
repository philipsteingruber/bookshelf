import type { ReadStatus } from "@/generated/prisma/enums";
import { statusHasFinishedAt } from "@/lib/book/status-transition";

export interface FinishedAtCandidate {
  id: number;
  title: string;
  author: string;
  status: ReadStatus;
  finishedAt: Date | null;
}

/** finishedAt only belongs on READ books; any other book that has one is stale. */
export function selectStaleFinishedAt<T extends FinishedAtCandidate>(books: T[]): T[] {
  return books.filter((book) => !statusHasFinishedAt(book.status) && book.finishedAt !== null);
}

export interface CleanupStaleFinishedAtOptions {
  books: FinishedAtCandidate[];
  apply: boolean;
  log: (line: string) => void;
  /** Clears finishedAt on the given book ids and resolves to the number of rows changed. */
  clearFinishedAt: (ids: number[]) => Promise<number>;
}

/**
 * Lists every non-READ book that still has a finishedAt and, when `apply` is set,
 * clears those dates. Resolves to the number of books cleared (0 in a dry run).
 */
export async function cleanupStaleFinishedAt(options: CleanupStaleFinishedAtOptions): Promise<number> {
  const { books, apply, log, clearFinishedAt } = options;
  const stale = selectStaleFinishedAt(books);

  if (stale.length === 0) {
    log("No non-READ books with a finishedAt.");
    return 0;
  }

  log(`\n=== Stale finishedAt cleanup — ${apply ? "APPLYING" : "DRY RUN"} ===\n`);
  log(`Found ${stale.length} non-READ book(s) with a finishedAt:\n`);
  for (const book of stale) {
    log(`  • [${book.id}] ${book.title} (${book.status}) finishedAt ${book.finishedAt?.toISOString()}`);
  }

  if (!apply) {
    log("\nRun with --apply to clear these dates.");
    return 0;
  }

  const cleared = await clearFinishedAt(stale.map((book) => book.id));
  log(`\nDone. Cleared finishedAt on ${cleared} book(s).`);
  return cleared;
}
