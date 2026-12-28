# Bookshelf

A personal book-tracking app: what you own, what you're reading, and how much you read over time.

## Year in Review

**Year in Review**:
A retrospective of one calendar year of reading, made up of a **Story** followed by a **Summary Card**. Exists only for years with at least five **Finished Books**, including the current year as a live preview once it qualifies.
_Avoid_: Wrapped, recap, annual report

**Story**:
The sequence of full-screen slides that presents a **Year in Review** one stat at a time. It plays on its own, each slide staying up for its own duration (longer for slides with lists), and stops on the **Summary Card**; the reader can pause it, or move between slides at any time. It starts paused when the reader prefers reduced motion.
_Avoid_: Slideshow, carousel

**Summary Card**:
The final, single-image condensation of a **Year in Review**, designed to be exported and shared outside the app. Comes in two formats chosen on the last slide: square (1:1, for chats, the default) and portrait (9:16, for phone stories). The portrait card also names each **Top Genre** and **Completed Series**.
_Avoid_: Share image, overview page

**Finished Book**:
A book whose reading was completed within a given year or **Period** and that meets the **Reading Threshold**; when it belongs is determined by when it was finished, in the reader's timezone.
_Avoid_: Read book, completed book

**Abandoned Book**:
A book the reader stopped reading without finishing (DNF), belonging to the year it was abandoned in. The abandonment stays in that year even if the reader later resumes, **Restarts** or finishes the book, and a book abandoned in several years is an Abandoned Book in each. A book finished in the same year it was abandoned is only a **Finished Book** for that year. Pages read in it still count toward **Pages Read**.
_Avoid_: Unfinished book, dropped book

**Restart**:
Taking up an unfinished book again from the beginning: its progress returns to zero, while the reading done before still counts toward every reading stat. Pages read again after a Restart count again toward **Pages Read**. Distinct from a reread, which applies to a finished book and isn't supported.
_Avoid_: Reset (that means moving a book back to To Read, which erases its reading), reread, start over

**Pages Read**:
The pages the reader progressed through within a given year or **Period**, across every non-**Private** book with progress in that year, finished or not. When a book marked read has unlogged pages left, they count as read on the day it was finished, whether or not it meets the **Reading Threshold**.
_Avoid_: Pages finished

**Reading Calendar**:
One calendar year of days, in the reader's timezone, each shaded by how many **Pages Read** fell on it, relative to the reader's other reading days that year. A day is dated by when its progress was recorded, so reading picked up by a sync lands on the day of the sync. Shown for the current year on the reading history and for each year as a slide in its **Story**.
_Avoid_: Heatmap, activity calendar, contribution graph

**Reading Threshold**:
The minimum page count a book needs to count toward the reader's yearly goal and toward a **Year in Review**'s book-based stats. Books below it still contribute to **Pages Read**.
_Avoid_: Minimum length, page limit

**Private Book**:
A book whose reading doesn't count: it contributes nothing to any reading stat the app shows (yearly goal, **Pages Read**, streaks, or any part of a **Year in Review**), and is hidden from the dashboard. The one exception is the dashboard when the reader chooses to show Private Books there: it then lists them and counts their reading in every stat and chart on the dashboard, and nowhere else. It stays visible everywhere else, marked as private. A book is private either because the reader marked it so, or automatically because it has a **Private Genre** and the reader hasn't marked it public. Any manual choice sticks until the reader hands the book back to its **Genres**.
_Avoid_: Hidden book, excluded book

**Genre**:
A category a book belongs to, taken from the reader's ebook library; a book has a few at most.
_Avoid_: Tag, category, subject

**Private Genre**:
A **Genre** the reader has chosen to make **Private Books** of: every book with it becomes private unless the reader has marked that book public.
_Avoid_: Hidden genre

**Steam Level**:
How explicit a romance is, from 1 (glimpses and kisses) to 5 (explicit and plentiful), taken from the reader's ebook library, which looks it up for romance books. The library owns it: the app shows it and filters and sorts by it, but never edits it. Most books have none.
_Avoid_: Spice (a different 1–3 per-chapter scale used by reading companions), steam rating or heat rating (a book's rating is the reader's own stars)

**Top Author**:
An author with the most **Finished Books** in a year or **Period**, counting each credited author of a co-written book separately.
_Avoid_: Favourite author

**Top Genre**:
One of the (at most three) **Genres** with the most **Finished Books** in a year or **Period**, ranked by that count and then by name. A **Private Genre** is never a Top Genre, even on a book the reader marked public.
_Avoid_: Favourite genre

**Started Series**:
A series whose first READ book (the earliest finished, in the reader's timezone) falls in a given year. READ books of any length count, not only **Finished Books**: the **Reading Threshold** is ignored, as for **Completed Series**. A series is started once: a later year with more books of it doesn't start it again. **Private Books** are ignored.
_Avoid_: New series, picked-up series

**Completed Series**:
A series with at least two non-**Private** books in the reader's library, all of them READ, the last of which was finished in a given year. READ books of any length count, not only **Finished Books**: a short series entry such as a novella falls below the **Reading Threshold** but must not block the series from completing. Judged on the books the reader has, not the series' real length. A series can be a **Started Series** and a **Completed Series** in the same year.
_Avoid_: Finished series

## Stats

**Period**:
A span of whole days the reader picks to look at their reading stats for, in the reader's timezone and including both its first and last day: this year, the last 12 months, a past calendar year, all time, or any custom range. A **Year in Review** always covers one calendar year, not a Period.
_Avoid_: Date range, time frame, window

## Streaks

**Reading Streak**:
A run of consecutive days, in the reader's timezone, on each of which the reader read at least the **Streak Minimum** of pages in non-**Private** books. The current streak stays alive while its last day is today or yesterday. The automation APIs keep their own streak that also counts **Private Books** (ADR 0003).
_Avoid_: Daily streak, reading chain

**Streak Minimum**:
The number of pages the reader must read in a day for that day to extend a **Reading Streak**; the reader chooses it.
_Avoid_: Streak threshold, daily goal

## Look and feel

**Theme**:
A named visual style for the whole app (its palette, typefaces and shape), chosen by the reader per device. Every Theme exists in each **Appearance**.
_Avoid_: Style, skin, variant

**Appearance**:
Whether the app is shown light or dark, or follows the device's setting. Independent of the **Theme**.
_Avoid_: Theme, color mode, dark mode (as the setting's name)

## Companions

**Reading Companion**:
A spoiler-sealed guide to one book: its characters, chapter summaries, content flags and analysis. Made and kept outside Bookshelf; Bookshelf only points the reader to it.
_Avoid_: Book companion, guide, companion (on its own)
