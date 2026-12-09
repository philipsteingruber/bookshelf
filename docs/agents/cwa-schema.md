# CWA Database Schema

Path: `E:\docker\data\cwa\config\app.db` (SQLite)

> **Warning:** Always stop the CWA Docker container before reading this database. The container holds a write lock; reading while it's running risks returning stale or corrupt data.

All `book_id` values are Calibre book IDs — a completely separate namespace from Bookshelf book IDs. The same physical book will almost certainly have a different ID in each system.

---

## Tables used by the Calibre sync

### `book_read_link`

One row per user per book. Tracks whether the book has been read in CWA.

| Column                      | Type             | Notes                                        |
| --------------------------- | ---------------- | -------------------------------------------- |
| `id`                        | INTEGER PK       | Auto-increment                               |
| `book_id`                   | INTEGER          | Calibre book ID                              |
| `user_id`                   | INTEGER          | CWA user ID (always 1 in single-user setups) |
| `read_status`               | INTEGER NOT NULL | `0` = unread, `1` = read, `2` = reading      |
| `last_modified`             | DATETIME         | When the status was last changed             |
| `last_time_started_reading` | DATETIME         | Nullable; populated when reading begins      |
| `times_started_reading`     | INTEGER NOT NULL | Count of reading sessions started            |

**Bookshelf usage:** The sync reads `read_status` to derive the book's status (`TO_READ` / `READ` / `READING`). A book with `read_status = 1` but no KOReader progress (`readPercent` is null) is treated as read with no progress row — matching the UI's "mark as read" path.

---

### `kobo_reading_state`

One row per user per book synced via KOReader/Kobo. Acts as the parent record for Kobo sync data.

| Column               | Type       | Notes                                                  |
| -------------------- | ---------- | ------------------------------------------------------ |
| `id`                 | INTEGER PK | Referenced by `kobo_bookmark` and `kobo_statistics`    |
| `user_id`            | INTEGER    | CWA user ID                                            |
| `book_id`            | INTEGER    | Calibre book ID                                        |
| `last_modified`      | DATETIME   | When any KOReader sync data for this book last changed |
| `priority_timestamp` | DATETIME   | Internal Kobo sync ordering timestamp                  |

**Bookshelf usage:** Used as the join key to reach `kobo_bookmark.progress_percent`. The sync orders by `last_modified DESC` and takes the first row per `book_id` to get the most recent progress.

---

### `kobo_bookmark`

One row per `kobo_reading_state` (1:1 in practice). Holds the actual reading position reported by KOReader.

| Column                            | Type       | Notes                                                                                                        |
| --------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------ |
| `id`                              | INTEGER PK |                                                                                                              |
| `kobo_reading_state_id`           | INTEGER    | FK → `kobo_reading_state.id`                                                                                 |
| `last_modified`                   | DATETIME   | When KOReader last synced this position                                                                      |
| `location_source`                 | VARCHAR    | EPUB file path of the current chapter (e.g. `OEBPS/chapter01.xhtml`)                                         |
| `location_type`                   | VARCHAR    | Kobo span type, e.g. `KoboSpan`                                                                              |
| `location_value`                  | VARCHAR    | Span identifier within the chapter, e.g. `kobo.1.1`                                                          |
| `progress_percent`                | FLOAT      | **0–100.** Position including front/back matter. This is the value the sync uses.                            |
| `content_source_progress_percent` | FLOAT      | 0–100. Position within the actual content, excluding front/back matter. Often lower than `progress_percent`. |

**Bookshelf usage:** `progress_percent` is used as `readPercent`. It is nullable — a `kobo_reading_state` row with a null `progress_percent` means the book has been synced but never opened in KOReader. When `readPercent > 0` at book creation time, a `ReadingProgress` row is written in the same transaction so the book counts toward page/streak stats.

**Note on the two percent fields:** `progress_percent` reflects the Kobo device's overall file position (can reach 100% before the last content page due to back matter). `content_source_progress_percent` reflects position within the narrative content. The sync uses `progress_percent` exclusively.

---

### `shelf`

Named shelves that books can be placed on.

| Column          | Type       | Notes                                           |
| --------------- | ---------- | ----------------------------------------------- |
| `id`            | INTEGER PK |                                                 |
| `uuid`          | VARCHAR    | UUID, used by Kobo sync protocol                |
| `name`          | VARCHAR    | Human-readable name, e.g. `"Read Next"`         |
| `is_public`     | INTEGER    | Boolean; `0` = private                          |
| `user_id`       | INTEGER    | CWA user ID                                     |
| `kobo_sync`     | BOOLEAN    | Whether this shelf is synced to the Kobo device |
| `created`       | DATETIME   |                                                 |
| `last_modified` | DATETIME   |                                                 |

**Bookshelf usage:** The sync looks up the shelf named `"Read Next"` to find its `id`, then queries `book_shelf_link` to identify which books are queued.

---

### `book_shelf_link`

Many-to-many join between books and shelves.

| Column       | Type       | Notes                                |
| ------------ | ---------- | ------------------------------------ |
| `id`         | INTEGER PK |                                      |
| `book_id`    | INTEGER    | Calibre book ID                      |
| `order`      | INTEGER    | Display order within the shelf       |
| `shelf`      | INTEGER    | FK → `shelf.id`                      |
| `date_added` | DATETIME   | When the book was added to the shelf |

**Bookshelf usage:** The sync queries this table (joined to `shelf` by name `"Read Next"`) to build the set of `book_id`s on that shelf. During sync, any book on Read Next whose derived status (ignoring shelf membership) has advanced past `TO_READ` — i.e. `READING`, `READ`, or `DNF` — is deleted from this table. This covers books started on KOReader (`readPercent > 0`), marked read in CWA (`read_status = 1`), or marked DNF in Calibre, all of which make the queue entry stale.

---

## Tables not used by the sync

These exist in the database but the Calibre sync script ignores them entirely.

| Table                                                                                                                                                                    | Purpose                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `kobo_statistics`                                                                                                                                                        | KOReader reading time data (`remaining_time_minutes`, `spent_reading_minutes`). Linked to `kobo_reading_state`. |
| `kobo_synced_books`                                                                                                                                                      | Tracks which books have been pushed to the Kobo device. No status information.                                  |
| `archived_book`                                                                                                                                                          | CWA's archive flag per book per user (`is_archived` BOOLEAN).                                                   |
| `bookmark`                                                                                                                                                               | CWA's internal bookmark positions (format + key string, no percent).                                            |
| `downloads`                                                                                                                                                              | Records book download events.                                                                                   |
| `kosync_progress`                                                                                                                                                        | KOSync protocol progress (used by non-Kobo KOReader devices). Different from `kobo_bookmark`.                   |
| `magic_shelf`                                                                                                                                                            | Rule-based dynamic shelves (JSON `rules` field).                                                                |
| `magic_shelf_cache`                                                                                                                                                      | Cached membership list for magic shelves.                                                                       |
| `hidden_magic_shelf_templates`                                                                                                                                           | UI state for hiding magic shelf template suggestions.                                                           |
| `kobo_annotation_sync`                                                                                                                                                   | Kobo highlights and notes, optionally synced to Hardcover.                                                      |
| `hardcover_book_blacklist`                                                                                                                                               | Per-book opt-out from Hardcover annotation/progress sync.                                                       |
| `hardcover_match_queue`                                                                                                                                                  | Pending Hardcover book matching results awaiting user review.                                                   |
| `flask_dance_oauth` / `flask_settings` / `oauthProvider` / `registration` / `remote_auth_token` / `settings` / `user` / `user_session` / `thumbnail` / `sqlite_sequence` | CWA application infrastructure (auth, settings, users, thumbnails, SQLite internal).                            |
