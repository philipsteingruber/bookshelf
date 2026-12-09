/**
 * Backfill rule for DNF books that predate `Book.dnfAt` (ADR 0001):
 * a book was abandoned when its last reading-progress entry was logged.
 * Returns null when there is no progress, so the book stays undated.
 */
export function deriveDnfAt(progress: { createdAt: Date }[]): Date | null {
  let latest: Date | null = null;
  for (const entry of progress) {
    if (latest === null || entry.createdAt > latest) {
      latest = entry.createdAt;
    }
  }
  return latest;
}

export interface DnfAtCandidate {
  id: number;
  title: string;
  readingProgresses: { createdAt: Date }[];
}

export interface BackfillDnfAtOptions {
  /** Undated DNF books. */
  books: DnfAtCandidate[];
  apply: boolean;
  log: (line: string) => void;
  logError: (line: string) => void;
  /** Sets dnfAt on one book if it is still an undated DNF; resolves to whether it was written. */
  setDnfAt: (id: number, dnfAt: Date) => Promise<boolean>;
}

/**
 * Dates undated DNF books from their most recent progress entry and lists them; DNFs without progress stay
 * undated. Writes nothing in a dry run. Prints a `MAINTENANCE_RESULT` line for the maintenance runner.
 */
export async function backfillDnfAt(options: BackfillDnfAtOptions): Promise<void> {
  const { books, apply, log, logError, setDnfAt } = options;
  const toUpdate = books.flatMap((book) => {
    const dnfAt = deriveDnfAt(book.readingProgresses);
    return dnfAt ? [{ book, dnfAt }] : [];
  });
  const undated = books.length - toUpdate.length;

  if (toUpdate.length === 0) {
    log(`No undated DNF books with reading progress (${undated} without progress stay undated).`);
    log("MAINTENANCE_RESULT: changes=0");
    return;
  }

  log(`\n=== dnfAt Backfill — ${apply ? "APPLYING" : "DRY RUN"} ===\n`);
  log(`Found ${toUpdate.length} undated DNF book(s) to date (${undated} without progress stay undated):\n`);
  for (const { book, dnfAt } of toUpdate) {
    log(`  • [${book.id}] ${book.title}: ${dnfAt.toISOString()}`);
  }

  if (!apply) {
    log("\nRun with --apply to write changes.");
    log(`MAINTENANCE_RESULT: changes=${toUpdate.length}`);
    return;
  }

  let succeeded = 0;
  let failed = 0;
  for (const { book, dnfAt } of toUpdate) {
    try {
      if (await setDnfAt(book.id, dnfAt)) {
        succeeded++;
      } else {
        log(`  - Skipped [${book.id}] "${book.title}": no longer an undated DNF`);
      }
    } catch (err) {
      logError(
        `  ✗ Failed to update [${book.id}] "${book.title}": ${err instanceof Error ? err.message : String(err)}`,
      );
      failed++;
    }
  }

  log(`\nDone. ${succeeded} updated, ${failed} failed.`);
}
