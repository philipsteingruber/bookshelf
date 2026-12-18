# The dashboard's "Show private books" toggle also switches its stats

ADR 0003 leaves private reading out of every stat in the app. With the dashboard's trend charts, the reader wants to see their full reading on the dashboard when they choose to. So the "Show private books" toggle now applies to every stat and chart on the dashboard, not only to its book lists: the number cards, the reading goal card (count and on-track message), the weekly Pages Read chart, the goal pace chart and the books-per-month chart. The dashboard therefore always agrees with itself. Everywhere else (History, streaks, the Year in Review) keeps leaving Private Books out, and the toggle stays off by default.

## Considered Options

- **Always leave Private Books out of dashboard stats (ADR 0003 as written).** Rejected: the reader wants the dashboard to show all their reading on request.
- **Only the new charts follow the toggle.** Rejected: with the toggle on, the goal pace chart and the goal card beside it would show different counts for the same year.

## Consequences

- The reading-stat calculations take a flag for whether to include Private Books. Callers outside the dashboard always pass "leave them out".
- The toggle is stored per device, so two devices can show different dashboard numbers for the same reader.
- The goal history on the History page never includes Private Books, so this year's goal count there can differ from the dashboard's while the toggle is on.
