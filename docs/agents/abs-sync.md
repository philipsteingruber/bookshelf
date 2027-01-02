# Audiobookshelf sync

`scripts/sync-abs.ts` brings Bookshelf in line with Audiobookshelf (ABS) in two steps: first the books themselves, then their status and progress. Agents write and test the logic in `scripts/lib/`; only the maintainer runs the sync.

## Books (`abs-catalog-*.ts`)

Reads every item of every ABS book library, started or not.

- **Create:** a book Bookshelf doesn't have starts as To Read. The progress step that follows moves it on.
- **Link:** every matched book stores its item id in `Book.absItemId`.
- **Update details and Genres:** only for books without a `calibreId`, because the Calibre sync looks after the others. Once that sync is retired, clearing a book's `calibreId` hands it over to ABS. An empty field in ABS changes nothing. Rating, status, Steam Level, cover and page count are never updated.
- **Page count:** estimated from the ebook when the book is created. A book without one is listed in every run until it has a page count.
- **Never delete:** a book whose item is gone is only listed.

Two items of one book (an ebook and an audiobook) make one Bookshelf book, which follows the item with the audiobook.

The steps that write a book are shared with the Calibre sync: `createBook`, `applyMetadataUpdates` and `applyGenreUpdates` in `calibre-sync-apply.ts`, and the comparison in `sync-details.ts`.

## Matching (`book-match.ts`)

Both steps find a book by its `absItemId`, then ISBN, then title and author. A missed match creates a duplicate and a wrong one overwrites another book's details, so the last attempt is narrow: it ignores a subtitle only when one of the titles has none, and never takes one volume or series number for another. The Calibre sync uses the same matcher to recognize a book this sync created first.

When the choice isn't clear (several books fit, or the series number belongs to another book), the sync changes nothing and lists the item under `TO CORRECT IN ABS`. Correct the title, author or series there rather than adding a rule to the code.

A book's ebook and audiobook items are recognized as one by their titles. Retitling only one of them can therefore create a second book.

## Progress (`abs-sync-*.ts`, `hylla-sync-reader.ts`)

The audiobook position comes from ABS, and the ebook position from Hylla if the `HYLLA_*` settings are there. The furthest current one counts.
