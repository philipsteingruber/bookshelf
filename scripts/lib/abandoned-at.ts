/**
 * Backfill rule for DNF books that predate `Book.abandonedAt` (ADR 0001):
 * a book was abandoned when its last reading-progress entry was logged.
 */
export function deriveAbandonedAt(progress: { createdAt: Date }[]): Date | null {
  let latest: Date | null = null;
  for (const entry of progress) {
    if (latest === null || entry.createdAt > latest) {
      latest = entry.createdAt;
    }
  }
  return latest;
}
