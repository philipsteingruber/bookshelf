# Reading format (ebook, audiobook, print)

Bookshelf doesn't record which format a book was read in.

## Why this is out of scope

Bookshelf measures how much you read, in pages, whatever the source. Audiobook progress is converted to pages on purpose, so that every reading stat (Pages Read, the Reading Calendar, streaks, the yearly goal) works the same way for every book.

Adding a format would break that single unit. A book can be read as an ebook and an audiobook at the same time, with positions kept in sync, so the format would have to be a set rather than a single value. Each sync would need to keep it current, books already in the library would have no way to get it filled in, and every stat would face the question of whether to split by format. The extra rules would cost more than the breakdown is worth.

## Prior requests

- #179: "Record how a book was read: ebook, audiobook or print"
