/** A DNF book with an abandonment date (`dnfAt`), and the dates of the Abandonment entries it already has. */
export interface AbandonmentCandidate {
  id: number;
  title: string;
  /** The book's current progress, which its Abandonment entry carries (so the entry credits no pages). */
  progress: number;
  dnfAt: Date;
  abandonmentDates: Date[];
}

export interface BackfillAbandonmentsOptions {
  /** DNF books that have a `dnfAt`. */
  books: AbandonmentCandidate[];
  apply: boolean;
  log: (line: string) => void;
  logError: (line: string) => void;
  /** Records one Abandonment entry dated to the book's `dnfAt`; resolves to whether it was written. */
  recordAbandonment: (book: AbandonmentCandidate) => Promise<boolean>;
}

/** Whether one of the book's Abandonment entries is dated exactly to its `dnfAt`. */
export const hasAbandonmentAtDnfAt = (book: Pick<AbandonmentCandidate, "dnfAt" | "abandonmentDates">): boolean =>
  book.abandonmentDates.some((date) => date.getTime() === book.dnfAt.getTime());

/**
 * One-off backfill for ADR 0006: gives every DNF book with a `dnfAt` one Abandonment entry dated to it, so its
 * abandonment stays in its year once abandonments are read from history. A book that already has an
 * Abandonment entry at its `dnfAt` (marked DNF after the change) is skipped, so a re-run writes nothing new.
 * Lists the books and writes nothing in a dry run. Prints a `MAINTENANCE_RESULT` line for the maintenance runner.
 * Resolves to the number of failed writes, so the script can exit non-zero when any failed.
 */
export async function backfillAbandonments(options: BackfillAbandonmentsOptions): Promise<{ failed: number }> {
  const { books, apply, log, logError, recordAbandonment } = options;
  const toRecord = books.filter((book) => !hasAbandonmentAtDnfAt(book));

  if (toRecord.length === 0) {
    log("Every DNF book with an abandonment date already has its Abandonment entry.");
    log("MAINTENANCE_RESULT: changes=0");
    return { failed: 0 };
  }

  log(`\n=== Abandonment Backfill — ${apply ? "APPLYING" : "DRY RUN"} ===\n`);
  log(`Found ${toRecord.length} DNF book(s) to give an Abandonment entry:\n`);
  for (const book of toRecord) {
    log(`  • [${book.id}] ${book.title}: ${book.dnfAt.toISOString()}`);
  }

  if (!apply) {
    log("\nRun with --apply to write changes.");
    log(`MAINTENANCE_RESULT: changes=${toRecord.length}`);
    return { failed: 0 };
  }

  let succeeded = 0;
  let failed = 0;
  for (const book of toRecord) {
    try {
      if (await recordAbandonment(book)) {
        succeeded++;
      } else {
        log(`  - Skipped [${book.id}] "${book.title}": no longer DNF at that date, or already recorded`);
      }
    } catch (err) {
      logError(
        `  ✗ Failed to record [${book.id}] "${book.title}": ${err instanceof Error ? err.message : String(err)}`,
      );
      failed++;
    }
  }

  log(`\nDone. ${succeeded} recorded, ${failed} failed.`);
  return { failed };
}
