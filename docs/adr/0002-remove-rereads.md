# Reread support is removed

Bookshelf had reread support: the sync detected a progress drop on a READ book as a reread start, moved the old `finishedAt` into `previousFinishedAt`, set `rereadAt`, and counted every finish in yearly stats and pages. The reader doesn't use or value rereads, and they complicated every rule about finishing a book: which year a book counts in, Pages Read, and what `finishedAt` means when a book leaves READ. We removed the feature. Each book keeps only its current `finishedAt`; earlier finish dates (`previousFinishedAt`) and `rereadAt` are dropped. The sync now ignores a progress drop on a READ book.

## Considered Options

- **Keep rereads and count only the latest finish in the Year in Review**: rejected because the dashboard and the Year in Review would disagree on finished counts.
- **Keep rereads and support them in the Year in Review**: rejected as complexity for a feature nobody wants.

## Consequences

- The earlier finish dates of reread books are lost. The removal lists affected books in a dry run before the columns are dropped.
- `resetAt` stays: it belongs to resetting a book to TO_READ/READ_NEXT, not to rereads.
- Re-adding rereads later means a new data model; nothing remains to build on.
