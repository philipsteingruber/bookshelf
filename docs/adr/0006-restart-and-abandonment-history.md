# Abandonments and Restarts are permanent events in a book's reading history

A reader who abandons a book and later takes it up again from the start needs two things the old model couldn't give. The reading done before must keep counting. The earlier abandonment must stay in the year it happened. We add a **Restart** for unfinished books (DNF or Reading). It brings progress back to zero, keeps every earlier progress entry, and is recorded as an entry in the book's reading history. Abandonments are recorded the same way, as dated history entries, so a book can be an **Abandoned Book** in every year it was abandoned. This replaces the rule of ADR 0001 (since deleted) that the abandonment date, `Book.dnfAt`, exists only while the book is DNF. Finished books still can't be restarted: rereads stay removed (ADR 0002).

## Considered Options

- **`dnfAt` as the only abandonment date, cleared when the book leaves DNF (ADR 0001).** We did this, and dropped it: resuming, restarting or finishing a book erased its abandonment from earlier years, so a past year's Year in Review changed because of what the reader did later.
- **Reuse the TO_READ/READ_NEXT reset to restart a book.** Rejected: that reset deletes the book's reading progress, which is right for undoing an accidental start. Keeping that progress would leave accidental starts in the stats for good.
- **Count re-read pages once.** Rejected: Pages Read and the Reading Calendar already credit each entry's gain over the previous one, so reading forward after a drop counts again. The dashboard's lifetime total moves to the same rule, so the two can't disagree.
- **Keep abandonment dates in a separate record.** Rejected so that each book has a single timeline, which the history table shows with Abandoned and Restarted markers.

## Consequences

- A book finished in the same year it was abandoned is only a Finished Book for that year. Abandonments in earlier years stay.
- An abandonment can be deleted from the history, to undo an accidental DNF, but not while the book is DNF because of it. A Restart can be deleted only while nothing has been logged after it and the book is still Reading. The second condition goes beyond "only while it's the latest entry": once the book has moved on (finished, abandoned again, reset), undoing the Restart would have to unwind that move too, so it is refused.
- Undoing a Restart is progress-only (#126). The book takes back the progress of the latest progress entry or earlier Restart before it (an Abandonment is never the source), and its start date is rebuilt from the previous Restart, or else its earliest entry. It stays Reading even if it was restarted from DNF: its Abandonment entries stay, so the Year in Review still counts the abandonment, and the reader can mark it DNF again by hand. A Restart doesn't record the status it restarted from.
- Moving a book to To Read or Read Next keeps its Abandonment entries and erases only its progress entries and Restarts. The abandonment happened, so an earlier year's Year in Review keeps it.
- Bookshelf owns a book's DNF state once it has an Abandonment entry. The Calibre sync ignores Calibre's DNF flag for such a book, so resuming it in Bookshelf isn't undone by a stale flag in Calibre (see `docs/agents/calibre-sync.md`).
- Syncs and the automation APIs treat a Restart as a boundary, just as they treat the TO_READ reset (`resetAt`). Source progress from before the Restart is never replayed. Progress-before calculations never anchor on rows from an earlier attempt.
- Carried over from ADR 0001: Calibre has no DNF date, so a book marked DNF by the sync or the mark-abandoned script is dated to the run that marked it. Books that were resumed before this change have lost their abandonment dates, and they can't be recovered.
- `Book.dnfAt` is dropped and ADR 0001 deleted (#116): a book's abandonment dates live only in its Abandonment entries, and the syncs gate on the latest one. An older export's `dnfAt` still imports, as an Abandonment entry.
