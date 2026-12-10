# Reading stats are computed on read, not cached

The dashboard's reading stats (the current and longest **Reading Streak**, total pages read, active days) are derived from the reader's non-private reading progress each time they are requested. We removed the `UserStats` cache that used to hold them. The cache had one reader, `user.getUserStats`, and it already had to be corrected on read because a stored current streak goes stale as days pass. Every write that changed the inputs had to remember to recalculate it, and several did not: editing a progress entry, changing a book's status, changing its page count, deleting a book, and some sync and script paths. The backfill script carried its own copy of the calculation and left out the privacy filter, writing private reading into the stats in breach of ADR 0003.

## Considered Options

- **Keep the cache and fix the missing recalculations.** Rejected: it keeps the rule "every write must remember" that had already failed in five places.
- **Keep the cache behind a single module for reading writes, which recalculates internally.** Rejected for the stats: it deepens the write side but keeps a cache with one reader whose only benefit is skipping a query that every write already ran. Routing writes through one module may still be worth doing for the book lifecycle rules, on its own merits.

## Consequences

- Each dashboard load reads the reader's whole reading-progress history. Revisit this decision if that becomes measurably slow; a cache would then need a single owner of every write that invalidates it, not per-caller recalculation.
- The in-app stats and the automation APIs' live streak now use the same computation, differing only in whether **Private Books** count (ADR 0003).
- Exports no longer contain stats. Imports still accept the field from older exports and ignore it.
