# DNF books are dated by `dnfAt`, which exists only while a book is DNF

The Year in Review places each abandoned (DNF) book in the year it was abandoned. We use the existing `Book.dnfAt` for this and make it reliable. It is set when a book becomes DNF, kept when DNF is re-submitted, and cleared whenever the book leaves DNF: through the UI, through the Calibre sync's DNF-resume, or by progress reaching 100%. Imports drop it on books that aren't DNF. A one-off, dry-run-first backfill dates older DNFs from their last reading-progress entry.

## Considered Options

- **A separate `abandonedAt` column**: built once on a stale base that predated `dnfAt`, then dropped because it duplicated an existing field.
- **Reusing `finishedAt` for DNF**: rejected because every consumer of `finishedAt` would have to filter by status.

## Consequences

- Calibre has no DNF date, so a book marked DNF through the sync (or the mark-abandoned script) is dated to the run that marked it, not to the day reading stopped. This is deliberate.
- DNFs with no `dnfAt` and no progress entries stay undated and appear in no year's review.
