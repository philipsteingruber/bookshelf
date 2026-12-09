import type { ReadStatus } from "@/generated/prisma/enums";

export interface StatusDateCandidate {
  id: number;
  title: string;
  status: ReadStatus;
  finishedAt: Date | null;
  dnfAt: Date | null;
}

export interface StaleStatusDates {
  book: StatusDateCandidate;
  clearFinishedAt: boolean;
  clearDnfAt: boolean;
}

/**
 * finishedAt only belongs on READ books (#26) and dnfAt only on DNF books (ADR 0001);
 * any other book that has one is stale. Returns only books with something to clear.
 */
export function selectStaleStatusDates(books: StatusDateCandidate[]): StaleStatusDates[] {
  return books
    .map((book) => ({
      book,
      clearFinishedAt: book.status !== "READ" && book.finishedAt !== null,
      clearDnfAt: book.status !== "DNF" && book.dnfAt !== null,
    }))
    .filter((change) => change.clearFinishedAt || change.clearDnfAt);
}

export interface CleanupStaleStatusDatesOptions {
  books: StatusDateCandidate[];
  apply: boolean;
  log: (line: string) => void;
  /** Clears finishedAt on the given book ids; resolves to the number of rows changed. */
  clearFinishedAt: (ids: number[]) => Promise<number>;
  /** Clears dnfAt on the given book ids; resolves to the number of rows changed. */
  clearDnfAt: (ids: number[]) => Promise<number>;
}

/**
 * Lists every book whose finishedAt or dnfAt doesn't match its status and, when
 * `apply` is set, clears those dates. Writes nothing in a dry run.
 */
export async function cleanupStaleStatusDates(options: CleanupStaleStatusDatesOptions): Promise<void> {
  const { books, apply, log, clearFinishedAt, clearDnfAt } = options;
  const stale = selectStaleStatusDates(books);

  if (stale.length === 0) {
    log("No books with a finishedAt or dnfAt that doesn't match their status.");
    return;
  }

  log(`\n=== Stale status dates cleanup — ${apply ? "APPLYING" : "DRY RUN"} ===\n`);
  log(`Found ${stale.length} book(s) with stale dates:\n`);
  for (const { book, clearFinishedAt: staleFinishedAt, clearDnfAt: staleDnfAt } of stale) {
    if (staleFinishedAt) {
      log(`  • [${book.id}] ${book.title} (${book.status}): finishedAt ${book.finishedAt?.toISOString()}`);
    }
    if (staleDnfAt) {
      log(`  • [${book.id}] ${book.title} (${book.status}): dnfAt ${book.dnfAt?.toISOString()}`);
    }
  }

  if (!apply) {
    log("\nDry run: nothing written. Run with --apply to clear these dates.");
    return;
  }

  const finishedAtIds = stale.filter((change) => change.clearFinishedAt).map((change) => change.book.id);
  const dnfAtIds = stale.filter((change) => change.clearDnfAt).map((change) => change.book.id);
  const finishedAtCleared = finishedAtIds.length > 0 ? await clearFinishedAt(finishedAtIds) : 0;
  const dnfAtCleared = dnfAtIds.length > 0 ? await clearDnfAt(dnfAtIds) : 0;

  log(`\nDone. Cleared finishedAt on ${finishedAtCleared} book(s) and dnfAt on ${dnfAtCleared} book(s).`);
}
