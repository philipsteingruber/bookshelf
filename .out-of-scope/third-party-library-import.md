# Importing another tracker's library export

Bookshelf doesn't import library exports from other trackers (Goodreads CSV, StoryGraph export and similar).

## Why this is out of scope

Bulk import from another tracker is a migration tool for someone switching trackers, used once. Bookshelf is a single reader's tracker. The library is already populated, and new books arrive through the ebook and audiobook library syncs.

Building the import would mean fragile work for a one-off:

- Matching every imported row against books the syncs already created (ISBN, then title and author), and deciding which side wins on conflicts.
- Making up reading history: Goodreads stores a finish date but no progress, so every finished book would need invented Pages Read, which would distort the Reading Calendar and the yearly stats.
- Following each service's export format as it changes.

What does stay supported: Bookshelf's own JSON/CSV export and import (for backups), and adding a single book from a Goodreads URL.

## Prior requests

- #183: "Import a Goodreads or StoryGraph library export"
