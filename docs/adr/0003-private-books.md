# Book privacy is derived from genres, with sticky manual overrides

A book's privacy has three modes rather than a yes/no flag: **Automatic** (private exactly while it has a Private Genre), **Private** and **Public**. The reader's manual choice always wins and is never undone by the genre rules, while Automatic books follow their genres as they change. We need the third mode because genres arrive late and can move: the hourly Calibre sync imports a book before the nightly genre classifier (in the homelab repo) has tagged it, and a forced reclassification can shift secondary genres. A one-off decision made at import would miss exactly the books auto-marking exists for, and a plain flag kept in sync with genres would undo the reader's manual "this one is fine" every night.

## Considered Options

- **Decide once at import, never re-evaluate.** Rejected: new books are usually Uncategorized when the sync first sees them.
- **A boolean flag kept in sync with genres.** Rejected: there's nowhere to record a manual override, so un-marking a book wouldn't stick.
- **A hardcoded list of private tags in the sync script.** Rejected in favour of storing genres in Bookshelf and choosing Private Genres in settings, so changing the rule doesn't need a code change and genres can be used elsewhere.

## Consequences

- Privacy is Bookshelf-only and never written back to Calibre.
- Private reading is left out of every stat shown in the app, both the dashboard and the Year in Review, so the two always agree (the same principle as ADR 0002). The one exception is the dashboard when the reader turns on "Show private books" (ADR 0007). Marking a book private changes past years' stats too.
- The automation APIs (`/api/automations/*`) ignore privacy entirely: they list every book and count private reading in their own numbers, because Concordance and Nucleus depend on complete data. As a result, Nucleus can show different pages and streak numbers from Bookshelf.
