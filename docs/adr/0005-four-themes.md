# Ship all four Themes, with Classic as the default

After comparing the four **Themes** (Classic, Paper & ink, Library green and Bold & playful) on real pages, we kept all of them as a per-device setting. The reader picks a Theme to suit their taste rather than the app imposing one look. A device that has never chosen a Theme gets Classic, so the original look stays the default. The cost is ongoing: every UI change has to look right in four Themes, each in light and dark **Appearance**, which makes eight combinations to check. Styling therefore has to go through theme tokens rather than hardcoded colors.

## Considered Options

- **Adopt a single winner and delete the rest.** Rejected: the reader wanted to keep the choice. A single Theme would have avoided the eight-way checking cost.
- **Keep a default plus one alternative.** Rejected for the same reason. It would have halved the checking cost.

## Consequences

- Adding or removing a Theme takes three edits: a registry entry, a token file and an `@import` (see `src/lib/theme/themes.ts`). A stored Theme that no longer exists falls back to Classic.
- The dev-only comparison panel and its shortcut were removed. Use the Theme picker in the header instead.
