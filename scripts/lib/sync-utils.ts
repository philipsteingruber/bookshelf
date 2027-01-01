import type { ReadStatus } from "@/generated/prisma/enums";
import { newestDate } from "@/lib/common/newest-date";

const STATUS_PRIORITY: Record<ReadStatus, number> = {
  DNF: 3,
  READ: 3,
  READING: 2,
  READ_NEXT: 1,
  TO_READ: 0,
};

export function statusPriority(status: ReadStatus): number {
  return STATUS_PRIORITY[status];
}

export function deriveStatus(
  readStatus: number | null,
  koboreadpct: number | null,
  dnf: boolean,
  isReadNext: boolean = false,
): ReadStatus {
  if (dnf) return "DNF";
  if (readStatus === 1 || koboreadpct === 100) return "READ";
  if (readStatus === 2 || (koboreadpct !== null && koboreadpct > 0 && koboreadpct < 100)) return "READING";
  if (isReadNext) return "READ_NEXT";
  return "TO_READ";
}

/**
 * The moments the reader deliberately overrode what the sync sources say. None touches Calibre/CWA or ABS.
 *
 * The rule: the newest override of any kind wins. A source signal counts only if it is newer than every one of these
 * moments, whichever kind the newest is. A Restart on Aug 1, a DNF on Sep 1 and a manual resume leave a source signal
 * dated Aug 15 ignored, even though it postdates the Restart.
 */
export interface SyncOverrides {
  // The date of the book's latest Abandonment entry (ADR 0006), null if it was never abandoned.
  abandonedAt: Date | null;
  // When the book was last reset to To Read or Read Next, null if never.
  resetAt: Date | null;
  // The date of the book's latest Restart entry (ADR 0006), null if it was never restarted.
  restartedAt: Date | null;
}

/** What a sync source reports for a book: its progress percentage and when it last changed, either unknown. */
export interface SourceSignal {
  progress: number | null;
  updatedAt: Date | null;
}

/**
 * Whether the source's signal is newer than the reader's newest override of any kind. Trivially true when there is no
 * override; false when there is one and the source timestamp is unknown, since then it can't be shown to be newer.
 */
export function postdatesLatestOverride(
  source: SourceSignal,
  { abandonedAt, resetAt, restartedAt }: SyncOverrides,
): boolean {
  const overriddenAt = newestDate(abandonedAt, resetAt, restartedAt);
  return overriddenAt === null || (source.updatedAt !== null && source.updatedAt > overriddenAt);
}

export function shouldUpdateStatus(
  book: { status: ReadStatus; progress: number | null } & SyncOverrides,
  derived: ReadStatus,
  source: SourceSignal,
): boolean {
  const current = book.status;
  const currentProgress = book.progress;
  const sourceProgress = source.progress;
  const sourceIsNewer = postdatesLatestOverride(source, book);

  // A Restart (ADR 0006) brings Bookshelf's progress back to 0 and the book
  // back to READING, but leaves Calibre/CWA and ABS holding the old position
  // until the reader opens the book again. A restarted book moves only on a
  // source signal newer than its newest override, which may be a later DNF or
  // reset rather than the Restart itself.
  if (book.restartedAt !== null && !sourceIsNewer) {
    return false;
  }
  // DNF and READ share a priority tier so neither sync source can silently
  // downgrade a finished/abandoned book. But a DNF book with newly-synced
  // progress means the user resumed it on their device — that should clear
  // DNF rather than get stuck there forever, so it's special-cased past the
  // priority tie instead of folded into STATUS_PRIORITY.
  //
  // That resume is only genuine if the source's own progress signal is newer
  // than the DNF decision (and any later override). Without that check, a
  // signal that already existed before the DNF (e.g. CWA's read_status left at
  // "Read" from months ago) would silently clear a DNF that was never actually
  // resumed. With no Abandonment entry or no source timestamp, don't risk a
  // silent clear.
  //
  // A newer timestamp alone isn't enough either: an ABS client re-saving an
  // unchanged position bumps mediaProgress.lastUpdate with no reading at all,
  // which revived an abandoned book (see docs/kb/bookshelf.md, 2026-09-29).
  // So when both sides report a percentage, the source must also be further
  // along than Bookshelf. With no source percentage (CWA's "Read" checkbox
  // alone), the timestamp is the only signal there is, so it still decides.
  if (current === "DNF" && (derived === "READING" || derived === "READ")) {
    const timestampNewer = book.abandonedAt !== null && sourceIsNewer;
    if (sourceProgress === null || currentProgress === null) {
      return timestampNewer;
    }
    return timestampNewer && sourceProgress > currentProgress;
  }
  // Same problem, one priority tier down: a book reset to TO_READ (by
  // mark-abandoned-books.ts's --reset-below branch, or manually via the UI)
  // wipes Bookshelf's own progress, but the source (ABS/Calibre) isn't
  // touched — it can still report the pre-reset progress it always had. Bare
  // priority comparison would let that stale signal immediately promote the
  // book straight back to READING, undoing the reset on the very next sync.
  //
  // A move to READ_NEXT is the same reset, so it gates the same way.
  //
  // Unlike DNF, TO_READ is also the default status for a book that was never
  // started — resetAt is null for the overwhelming majority of TO_READ books,
  // and that ordinary "starting a new book" case must keep working. So this
  // only gates when a reset actually happened (resetAt !== null); otherwise
  // it falls through to the same unconditional promotion as before.
  const isUnstarted = current === "TO_READ" || current === "READ_NEXT";
  if (isUnstarted && (derived === "READING" || derived === "READ") && book.resetAt !== null) {
    return sourceIsNewer;
  }
  return statusPriority(derived) > statusPriority(current);
}

// CWA stores KOSync's 0–1 fraction as a 0–100 percentage, so a value like
// 0.116 * 100 arrives as 11.600000000000001. Postgres hands that back as 11.6,
// which made shouldLogProgress see the same position as new progress on every
// hourly sync (see docs/kb/bookshelf-troubleshooting.md, 2026-10-15). Four
// decimals is the precision CWA itself reports.
export function normalizeProgressPercent(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

// Gates against the same newest override of any kind as shouldUpdateStatus, so a reset
// book's progress isn't reinflated from a source row that predates the reset.
//
// A drop (sourceProgress below currentProgress) is never logged. That
// includes a READ book whose source reports lower progress: rereads aren't
// supported (docs/adr/0002-remove-rereads.md), so the drop is ignored.
export function shouldLogProgress(source: SourceSignal, book: { progress: number } & SyncOverrides): boolean {
  if (source.progress === null || source.progress <= book.progress) return false;
  // A reset or Restart wipes Bookshelf's progress to 0, reopening the bare
  // comparison above, while the source keeps reporting whatever it held
  // beforehand. That stale value must not be replayed as new progress, so the
  // source's signal has to postdate every override.
  return postdatesLatestOverride(source, book);
}

export function deriveAbsStatus(progressPercent: number, isFinished: boolean): ReadStatus {
  if (isFinished || progressPercent >= 100) return "READ";
  if (progressPercent > 0) return "READING";
  return "TO_READ";
}
