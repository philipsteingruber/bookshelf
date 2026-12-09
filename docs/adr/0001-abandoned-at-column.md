# Abandoned books get their own `abandonedAt` timestamp

The Year in Review needs to know which year a DNF book was abandoned in, but neither bookshelf nor Calibre recorded a date for DNF (Calibre's `dnf` custom column is a plain boolean). We added a dedicated `Book.abandonedAt` column, set whenever a book's status becomes DNF, rather than reusing `finishedAt` or deriving the date from the book's last `ReadingProgress` entry.

## Considered Options

- **Reuse `finishedAt` for DNF**: rejected because every consumer of `finishedAt` (yearly goal, "recently finished" sort, Year in Review) would then need to filter by status to avoid counting abandoned books as finished.
- **Derive from the last `ReadingProgress` entry**: rejected as the primary source because DNFs with no logged progress could never be placed in a year. It is used once, as the backfill for DNFs that existed before the column.

## Consequences

- Books marked DNF through the Calibre sync are dated to the **sync run**, not to the day reading actually stopped, because Calibre has no date to copy. This is deliberate, not a bug.
- DNFs that predate the column and have no progress entries stay undated and appear in no year's review.
