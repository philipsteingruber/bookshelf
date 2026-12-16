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
 * The moments the reader deliberately overrode what the sync sources say. None touches Calibre/CWA or ABS, so a
 * source signal from before the newest of them is stale.
 */
export interface SyncOverrides {
  // The date of the book's latest Abandonment entry (ADR 0006), null if it was never abandoned.
  abandonedAt: Date | null;
  // When the book was last reset to To Read or Read Next, null if never.
  resetAt: Date | null;
  // The date of the book's latest Restart entry (ADR 0006), null if it was never restarted.
  restartedAt: Date | null;
}

export const NO_OVERRIDES: SyncOverrides = { abandonedAt: null, resetAt: null, restartedAt: null };

/** What a sync source reports for a book: its progress percentage and when it last changed, either unknown. */
export interface SourceSignal {
  progress: number | null;
  updatedAt: Date | null;
}

export function shouldUpdateStatus(
  book: { status: ReadStatus; progress: number | null },
  derived: ReadStatus,
  source: SourceSignal,
  { abandonedAt, resetAt, restartedAt }: SyncOverrides,
): boolean {
  const current = book.status;
  const currentProgress = book.progress;
  const sourceProgress = source.progress;
  const sourceUpdatedAt = source.updatedAt;

  // A Restart (ADR 0006) brings Bookshelf's progress back to 0 and the book
  // back to READING, but leaves Calibre/CWA and ABS holding the old position
  // until the reader opens the book again. A source signal that isn't newer
  // than the latest Restart predates it, so it can't finish, abandon or
  // otherwise move the book. With a Restart set and no source timestamp,
  // don't risk it. The DNF and reset gates below still apply on top, so the
  // newest of the three overrides is the one that decides.
  if (restartedAt !== null && (sourceUpdatedAt === null || sourceUpdatedAt <= restartedAt)) {
    return false;
  }
  // DNF and READ share a priority tier so neither sync source can silently
  // downgrade a finished/abandoned book. But a DNF book with newly-synced
  // progress means the user resumed it on their device — that should clear
  // DNF rather than get stuck there forever, so it's special-cased past the
  // priority tie instead of folded into STATUS_PRIORITY.
  //
  // That resume is only genuine if the source's own progress signal is newer
  // than the DNF decision. Without that check, a signal that already existed
  // before the DNF (e.g. CWA's read_status left at "Read" from months ago)
  // would silently clear a DNF that was never actually resumed. If either
  // timestamp is unknown, don't risk a silent clear.
  //
  // A newer timestamp alone isn't enough either: an ABS client re-saving an
  // unchanged position bumps mediaProgress.lastUpdate with no reading at all,
  // which revived an abandoned book (see docs/kb/bookshelf.md, 2026-09-29).
  // So when both sides report a percentage, the source must also be further
  // along than Bookshelf. With no source percentage (CWA's "Read" checkbox
  // alone), the timestamp is the only signal there is, so it still decides.
  if (current === "DNF" && (derived === "READING" || derived === "READ")) {
    const timestampNewer = abandonedAt !== null && sourceUpdatedAt !== null && sourceUpdatedAt > abandonedAt;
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
  // Unlike DNF, TO_READ is also the default status for a book that was never
  // started — resetAt is null for the overwhelming majority of TO_READ books,
  // and that ordinary "starting a new book" case must keep working. So this
  // only gates when a reset actually happened (resetAt !== null); otherwise
  // it falls through to the same unconditional promotion as before.
  if (current === "TO_READ" && (derived === "READING" || derived === "READ") && resetAt !== null) {
    return sourceUpdatedAt !== null && sourceUpdatedAt > resetAt;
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

// Takes the same SyncOverrides as shouldUpdateStatus. The two functions
// gate the same stale-source-signal problem against the same markers; when
// they diverged, a reset book had its status correctly held at TO_READ while
// its progress was silently reinflated from a source row that predated the
// reset (see docs/kb/bookshelf.md, 2026-08-31).
//
// A drop (sourceProgress below currentProgress) is never logged. That
// includes a READ book whose source reports lower progress: rereads aren't
// supported (docs/adr/0002-remove-rereads.md), so the drop is ignored.
export function shouldLogProgress(
  source: SourceSignal,
  currentProgress: number,
  { abandonedAt, resetAt, restartedAt }: SyncOverrides = NO_OVERRIDES,
): boolean {
  if (source.progress === null || source.progress <= currentProgress) return false;
  // Each of these markers records a moment the user deliberately overrode
  // what the sync sources say: abandoned a book (its latest Abandonment
  // entry, which outlives the DNF status per ADR 0006), reset it to TO_READ (which
  // WIPES progress to 0, reopening the bare `source.progress >
  // currentProgress` comparison above), or Restarted it (which brings
  // progress back to 0 the same way, ADR 0006). None touches Calibre/CWA or ABS,
  // so the source keeps reporting whatever it held beforehand — and that
  // stale value must not be replayed as new progress.
  //
  // The newest marker wins: the source's own signal has to postdate every
  // override, not just the most recently added one. If any marker is set and
  // the source timestamp is unknown, don't risk it.
  const overriddenAt = newestDate(abandonedAt, resetAt, restartedAt);
  if (overriddenAt !== null) {
    return source.updatedAt !== null && source.updatedAt > overriddenAt;
  }
  return true;
}

export function deriveAbsStatus(progressPercent: number, isFinished: boolean): ReadStatus {
  if (isFinished || progressPercent >= 100) return "READ";
  if (progressPercent > 0) return "READING";
  return "TO_READ";
}
