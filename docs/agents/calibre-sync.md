# Calibre / CWA sync

`scripts/sync-calibre.ts` imports reading state from two local SQLite databases on the maintainer's machine. Agents write and test the logic in `scripts/lib/`; only the maintainer runs the sync.

Full table and column references: `docs/agents/calibre-schema.md` and `docs/agents/cwa-schema.md`.

## Container lifecycle

The sync opens both databases read-only and never stops the CWA container. The scripts that still stop it (`backfill-page-count`, `check-missing-goodreads-ids`, `enrich-isbns`) stop it with `stopContainer()` and always restart it on completion, including on error or early exit. In those scripts, `process.exit()` bypasses the `finally` block that restarts the container, so any new validation or early exit runs _before_ `stopContainer()`.

## Calibre (`E:\docker\data\calibre-library\metadata.db`)

- Standard tables: `books`, `authors`, `books_authors_link`, `series`, `books_series_link`, `identifiers`. In `identifiers`, type `goodreads` holds the Goodreads ID and type `isbn` holds the ISBN, ISBN-10 and ISBN-13 alike.
- Custom columns the sync reads: `custom_column_23` is `datestarted` (DATETIME), `custom_column_29` is `dnf` (BOOL, did not finish).

## CWA (`E:\docker\data\cwa\config\app.db`)

- `book_read_link`: `book_id` (Calibre book ID) and `read_status` (0 unread, 1 read, 2 reading). Binary read state only.
- `kobo_reading_state` + `kobo_bookmark`: KOReader progress. `readPercent` is `kobo_bookmark.progress_percent` (0 to 100), joined via `kobo_reading_state_id`, taking the most recent row per book by `last_modified`. The Calibre `koboreadpct` custom column is not read.
- `shelf` + `book_shelf_link`: named shelves. Books on the `"Read Next"` shelf get `isReadNext`.

## Matching

Calibre/CWA IDs and bookshelf IDs are independent namespaces: CWA book 317 is not bookshelf book 317. ISBN is the cross-system key. The sync matches by ISBN first and falls back to a composite key (normalised title + author + series name + series index, from `scripts/lib/normalizer.ts`) only for books without an ISBN. Unmatched books are queued for creation.

## Deleting books gone from Calibre

A book deleted and re-imported in Calibre gets a new Calibre id, so its old Bookshelf row is left behind. The orphan can hold a series slot or ISBN that the re-imported book then fails to claim on every run. The sync can delete such books (`findDeletions` in `scripts/lib/calibre-sync-results.ts`):

- **Eligible:** a book the sync couldn't match whose `calibreId` is set and belongs to no book read from Calibre. Sync exclusions count as read from Calibre, so an excluded book is never eligible. Books without a `calibreId` (added by hand, ABS-only) never are.
- **Blocked by a reading history:** a status of Reading or Read, progress above 0, a rating, a start or finish date, a progress or Restart entry, or an Abandonment entry above 0%. A book marked DNF before it was started (an Abandonment at 0%) has none. `resetAt` and Read Next don't count. Blocked books are reported, never deleted.
- **Opt-in:** every run lists `WOULD DELETE` and `NOT DELETED: has reading history`. Only `--apply --delete-missing` deletes, and the section is then labelled `DELETED`. The cron runner (`scripts/run-calibre-sync.sh`) does not pass `--delete-missing`.
- **Empty-read guard:** when Calibre returns no books, nothing is deleted and the run says so.
- **Order and steps:** deletions run before every other apply step, so the freed series slot or ISBN is available to the same run's metadata update. Each one runs `deleteBookWithCleanup` (`src/lib/book/book-delete.ts`), the same function as the web UI's delete: the row, the series and authors left without books, and its Blob cover (best-effort).

## Book creation and stats

A book created with reading progress (`readPercent > 0`) also gets a `ReadingProgress` row in the same transaction, dated now, mirroring the web UI's log-progress action (`createReadingProgressInstance`), so it counts toward page and streak stats. A book created without progress, including one marked read in CWA with no KOReader progress (`read_status = 1`, `readPercent` null), gets no row, matching the UI's "mark as read"; it still counts in yearly books finished via `finishedAt`. A book the sync marks DNF, created or matched, gets an Abandonment entry carrying its progress, dated to the sync run because Calibre has no DNF date (ADR 0006). When the same run also logs higher progress for it, the progress row comes first and the Abandonment, dated after it, carries the new progress; a book that is already DNF gets none, and a sync resuming a DNF book keeps its Abandonment entries. Once a book has an Abandonment entry, Bookshelf owns its DNF: the sync ignores Calibre's `dnf` flag for it, so a book resumed or restarted in Bookshelf is neither marked DNF again nor given a new Abandonment while Calibre still flags it. Abandoning it again happens in Bookshelf. The sync has no stats step: reading stats are computed on read (ADR 0004).

## Genres

The sync reads each book's Calibre tags (`tags` + `books_tags_link`) and turns the ones on the canonical genre allowlist into Genres; every other tag, including `Uncategorized`, is ignored. Matching is case-insensitive and stores the canonical spelling. On every run it upserts the user's Genres by name (never touching `isPrivate`, never deleting a Genre) and replaces each created or updated book's Genre links. Genres are only ever looked up within the book's own user. Nothing is written back to Calibre, and `privacyMode` is never touched.

The allowlist lives in `scripts/lib/genre-allowlist.ts`, copied from `CANONICAL_TAGS` (minus `Uncategorized`) in `scripts/shared/tag_taxonomy.py` in the homelab repo. **Update it whenever the homelab taxonomy changes**, or new genres will be silently dropped.

## Steam Level

`Book.steamLevel` mirrors the Calibre identifier of type `romiosteam` (1 to 5). Calibre owns it: every run overwrites the stored level, and clears it when the identifier is gone or isn't a whole number from 1 to 5. The app never edits it. The sync doesn't check the book's Genres: whatever sets the identifier in Calibre decides which books have one.
