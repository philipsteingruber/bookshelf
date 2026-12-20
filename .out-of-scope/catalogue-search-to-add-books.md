# Adding books by catalogue search or barcode

Bookshelf doesn't search an external catalogue (Open Library, Google Books) or scan barcodes to add a book.

## Why this is out of scope

Almost every book in Bookshelf arrives through the ebook and audiobook library syncs, which bring the title, authors, series, cover and page count with them. Adding a book by hand is rare. For that case, two paths already exist: importing a single book from a Goodreads URL, and the manual form.

A catalogue search would add a search UI, a choice of catalogue (their page counts and covers are often unreliable), and code to map the results onto the form, all for a path that's rarely used. Barcode scanning would add camera handling on top of that.

The ISBN enrichment script already queries these catalogues, but only to fill in missing ISBNs on books that exist. That isn't a reason to build a way to add books from them.

## Prior requests

- #188: "Add a book by searching ISBN or title"
