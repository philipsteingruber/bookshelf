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
