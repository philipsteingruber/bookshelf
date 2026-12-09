# Calibre Database Schema

Path: `E:\docker\data\calibre-library\metadata.db` (SQLite)

> **Warning:** Always stop the CWA Docker container before reading or writing this database. The container holds a write lock on it while running.

All `book` (or `id`) values are Calibre-internal IDs — a completely separate namespace from Bookshelf and CWA book IDs.

---

## Core tables used by the sync

### `books`

One row per book. The central table — everything else joins to it.

| Column          | Type               | Notes                                                                                                                                                      |
| --------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`            | INTEGER PK         | Calibre book ID. Referenced as `book` in all link tables.                                                                                                  |
| `title`         | TEXT NOT NULL      | Display title. Default: `'Unknown'`.                                                                                                                       |
| `sort`          | TEXT               | Title sort key (e.g. `"Fellowship of the Ring, The"`).                                                                                                     |
| `timestamp`     | TIMESTAMP          | When the book was added to the library.                                                                                                                    |
| `pubdate`       | TIMESTAMP          | Publication date. Calibre stores `"0101-01-01 ..."` as a placeholder for unknown dates — the sync ignores years below 1000.                                |
| `series_index`  | REAL NOT NULL      | Position within series. Default: `1.0`. Null-series books still have a value; join to `books_series_link` to determine whether a series actually exists.   |
| `author_sort`   | TEXT               | Author sort key (e.g. `"Tolkien, J.R.R."`).                                                                                                                |
| `path`          | TEXT NOT NULL      | Relative path from library root to the book's directory (e.g. `"J.R.R. Tolkien/The Fellowship of the Ring (42)"`). Used to construct cover and file paths. |
| `uuid`          | TEXT               | Calibre-internal UUID. Not used by any sync or enrichment script.                                                                                          |
| `has_cover`     | BOOL               | `1` if a cover image exists at `{library_root}/{path}/cover.jpg`.                                                                                          |
| `last_modified` | TIMESTAMP NOT NULL | Last time Calibre metadata was edited.                                                                                                                     |

---

### `authors`

| Column | Type          | Notes                                           |
| ------ | ------------- | ----------------------------------------------- |
| `id`   | INTEGER PK    |                                                 |
| `name` | TEXT NOT NULL | Display name (e.g. `"J.R.R. Tolkien"`).         |
| `sort` | TEXT          | Sort form (e.g. `"Tolkien, J.R.R."`).           |
| `link` | TEXT NOT NULL | URL to author page, if set. Often empty string. |

---

### `books_authors_link`

| Column   | Type             | Notes             |
| -------- | ---------------- | ----------------- |
| `id`     | INTEGER PK       |                   |
| `book`   | INTEGER NOT NULL | FK → `books.id`   |
| `author` | INTEGER NOT NULL | FK → `authors.id` |

A book can have multiple authors. The sync uses `MIN(a.name)` to pick one deterministically.

---

### `series`

| Column | Type          | Notes                                    |
| ------ | ------------- | ---------------------------------------- |
| `id`   | INTEGER PK    |                                          |
| `name` | TEXT NOT NULL | Series name (e.g. `"The Horus Heresy"`). |
| `sort` | TEXT          | Sort form.                               |
| `link` | TEXT NOT NULL | Often empty string.                      |

---

### `books_series_link`

| Column   | Type             | Notes            |
| -------- | ---------------- | ---------------- |
| `id`     | INTEGER PK       |                  |
| `book`   | INTEGER NOT NULL | FK → `books.id`  |
| `series` | INTEGER NOT NULL | FK → `series.id` |

The series position comes from `books.series_index`, not this table. A book with no row here has no series.

---

### `identifiers`

Stores external IDs for each book. One row per identifier type per book.

| Column | Type             | Notes                                    |
| ------ | ---------------- | ---------------------------------------- |
| `id`   | INTEGER PK       |                                          |
| `book` | INTEGER NOT NULL | FK → `books.id`                          |
| `type` | TEXT NOT NULL    | Identifier namespace. Default: `'isbn'`. |
| `val`  | TEXT NOT NULL    | The identifier value.                    |

**Types used by scripts:**

| Type        | Used by                    | Notes                                                                                                                                                                                |
| ----------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `isbn`      | sync, enrich-isbns         | All ISBNs are stored under this type, regardless of whether they are ISBN-10 or ISBN-13. `enrich-isbns` looks for books with no row of this type and writes results here via upsert. |
| `goodreads` | sync, enrich-goodreads-url | Goodreads numeric ID (e.g. `"33138950"`).                                                                                                                                            |

**Other types present in the library** (not read by any script): `google`, `amazon`, `amazon_uk`, `asin`, `hardcover-id`, `hardcover-slug`, `grrating`, `grvotes`, `kobo`, `isbn-10`, `isbn-13`, and others. The sync ignores all of these.

---

### `comments`

Book description/blurb. At most one row per book.

| Column | Type             | Notes                                                                                                              |
| ------ | ---------------- | ------------------------------------------------------------------------------------------------------------------ |
| `id`   | INTEGER PK       |                                                                                                                    |
| `book` | INTEGER NOT NULL | FK → `books.id`                                                                                                    |
| `text` | TEXT NOT NULL    | HTML content. The sync strips HTML tags via `stripHtml()` in `calibre-sync-reader.ts` before storing as `summary`. |

---

### `data`

One row per file format stored for a book.

| Column              | Type             | Notes                                                                                                                                                               |
| ------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | INTEGER PK       |                                                                                                                                                                     |
| `book`              | INTEGER NOT NULL | FK → `books.id`                                                                                                                                                     |
| `format`            | TEXT NOT NULL    | Format string, e.g. `KEPUB`, `EPUB`, `PDF`.                                                                                                                         |
| `uncompressed_size` | INTEGER NOT NULL | File size in bytes.                                                                                                                                                 |
| `name`              | TEXT NOT NULL    | Filename without extension (e.g. `"Fellowship of the Ring - J.R.R. Tolkien"`). The actual file path is `{library_root}/{books.path}/{name}.{format.toLowerCase()}`. |

**Formats in the library:**

| Format           | Count | Notes                                                                        |
| ---------------- | ----- | ---------------------------------------------------------------------------- |
| `KEPUB`          | 391   | Kobo-optimized EPUB. **Preferred by the sync** when building `bookFilePath`. |
| `EPUB`           | 335   | Standard EPUB. Used by sync as fallback if no KEPUB.                         |
| `ORIGINAL_EPUB`  | 241   | Calibre backup of the original file before conversion. Ignored by sync.      |
| `ORIGINAL_KEPUB` | 241   | Calibre backup before Kobo conversion. Ignored by sync.                      |
| `PDF`            | 3     | Not used by any script.                                                      |

---

### `tags`

Canonical genre/category labels.

| Column | Type          | Notes                                             |
| ------ | ------------- | ------------------------------------------------- |
| `id`   | INTEGER PK    |                                                   |
| `name` | TEXT NOT NULL | Tag name (e.g. `"Science Fiction"`, `"Fantasy"`). |
| `link` | TEXT NOT NULL | Often empty string.                               |

**Bookshelf usage:** `enrich-tags` reads existing tags per book and writes new canonical tags here (inserting a new row if the tag name doesn't exist yet).

---

### `books_tags_link`

| Column | Type             | Notes           |
| ------ | ---------------- | --------------- |
| `id`   | INTEGER PK       |                 |
| `book` | INTEGER NOT NULL | FK → `books.id` |
| `tag`  | INTEGER NOT NULL | FK → `tags.id`  |

**Bookshelf usage:** `enrich-tags` reads this to determine which tags a book already has, and inserts new rows here when adding tags.

---

## Custom columns used by the sync

Custom column tables follow two schemas depending on whether the column is _normalized_ (uses a separate lookup table) or _non-normalized_ (stores values directly).

**Non-normalized** (used by sync) — schema: `id`, `book` (FK → `books.id`), `value`:

### `custom_column_23` — `datestarted` (Date Started)

| Column  | Type               | Notes                                                                                                                                                                                       |
| ------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`    | INTEGER PK         |                                                                                                                                                                                             |
| `book`  | INTEGER            | FK → `books.id`                                                                                                                                                                             |
| `value` | TIMESTAMP NOT NULL | ISO datetime string with timezone offset (e.g. `"2025-10-07 22:00:00+00:00"`). The sync converts this to a `Date` object and writes it to `Book.startedAt` in Bookshelf if not already set. |

---

### `custom_column_29` — `dnf` (Did Not Finish)

| Column  | Type          | Notes                                                                                                                                                                                                                                            |
| ------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`    | INTEGER PK    |                                                                                                                                                                                                                                                  |
| `book`  | INTEGER       | FK → `books.id`                                                                                                                                                                                                                                  |
| `value` | BOOL NOT NULL | Stored as INTEGER: `1` = DNF. Only books explicitly marked DNF have a row here — absence means not DNF. The sync derives `dnf=true` when `value = 1`, `dnf=false` otherwise. DNF takes priority over all other status signals in `deriveStatus`. |

---

## Custom columns not used by the sync

Most custom columns are Calibre UI conveniences — composite (computed) columns or Kobo sync data written by the KoboUtilities plugin. None are read or written by any Bookshelf script.

| Table                                           | Label                        | Type         | Description                                                                                                                                           |
| ----------------------------------------------- | ---------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `custom_column_3`                               | `koboreadpct`                | int          | Kobo read percent, synced by KoboUtilities. **Not read by the sync** — the sync reads `kobo_bookmark.progress_percent` from the CWA database instead. |
| `custom_column_5`                               | `kobolastread`               | datetime     | Last time the book was opened on Kobo.                                                                                                                |
| `custom_column_6`                               | `kobo_time_spent_reading`    | int          | Seconds spent reading, from Kobo.                                                                                                                     |
| `custom_column_7`                               | `kobo_rest_of_book_estimate` | int          | Estimated seconds remaining, from Kobo.                                                                                                               |
| `custom_column_15`                              | `pagecount`                  | int          | Page count (manually set or estimated).                                                                                                               |
| `custom_column_23`                              | `datestarted`                | datetime     | **Used by sync** — see above.                                                                                                                         |
| `custom_column_29`                              | `dnf`                        | bool         | **Used by sync** — see above.                                                                                                                         |
| `custom_column_1`                               | `collections`                | text (multi) | Kobo collections. Normalized — uses `books_custom_column_1_link`.                                                                                     |
| `custom_column_2`                               | `koboreadloc`                | text         | Last reading location string from Kobo. Normalized — uses `books_custom_column_2_link`.                                                               |
| `custom_column_4`                               | `koborating`                 | int          | Rating from Kobo device.                                                                                                                              |
| All others (8, 9, 11–14, 16, 18–22, 25, 26, 28) | various                      | composite    | Computed display columns (formatted time, days left, ratings display, etc.). Not stored — derived at query time by Calibre.                           |

---

## Tables not used by any script

| Table                                      | Purpose                                                         |
| ------------------------------------------ | --------------------------------------------------------------- |
| `annotations`                              | Calibre's built-in reader highlights and notes.                 |
| `annotations_dirtied` / `annotations_fts*` | Full-text search index for annotations.                         |
| `book_format_checksums`                    | Integrity checksums per format file.                            |
| `books_plugin_data`                        | Arbitrary key-value data written by Calibre plugins.            |
| `books_pages_link`                         | Page count data from a plugin.                                  |
| `conversion_options`                       | Per-book format conversion settings.                            |
| `feeds`                                    | Calibre news feed subscriptions.                                |
| `languages` / `books_languages_link`       | Language metadata.                                              |
| `last_read_positions`                      | Reading position tracking from Calibre's internal viewer.       |
| `library_id`                               | Single-row table with the library UUID.                         |
| `metadata_dirtied`                         | Tracks books needing metadata sync to device.                   |
| `preferences`                              | Calibre library-level settings.                                 |
| `publishers` / `books_publishers_link`     | Publisher names (rarely populated).                             |
| `ratings` / `books_ratings_link`           | Calibre star ratings (1–10 scale, stored as even numbers 2–10). |
| `sqlite_sequence`                          | SQLite internal auto-increment tracking.                        |
