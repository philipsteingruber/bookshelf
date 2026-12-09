import { describe, expect, it } from "vitest";

import { formatRereadListing, type RereadColumnsRow, selectBooksLosingRereadData } from "./reread-listing";

const row = (overrides: Partial<RereadColumnsRow> = {}): RereadColumnsRow => ({
  id: 1,
  title: "Dune",
  finishedAt: null,
  previousFinishedAt: [],
  rereadAt: null,
  ...overrides,
});

describe("selectBooksLosingRereadData", () => {
  it("selects a book that has earlier finish dates", () => {
    const book = row({ previousFinishedAt: [new Date("2024-03-01T00:00:00Z")] });
    expect(selectBooksLosingRereadData([book])).toEqual([book]);
  });

  it("selects a book that has a reread start date but no earlier finish dates", () => {
    const book = row({ rereadAt: new Date("2024-05-01T00:00:00Z") });
    expect(selectBooksLosingRereadData([book])).toEqual([book]);
  });

  it("skips a book with no earlier finish dates and no reread start date", () => {
    expect(selectBooksLosingRereadData([row({ finishedAt: new Date("2024-03-01T00:00:00Z") })])).toEqual([]);
  });
});

describe("formatRereadListing", () => {
  it("lists each book with its id, title, current finish, earlier finishes and reread start", () => {
    const lines = formatRereadListing([
      row({
        id: 7,
        title: "Dune",
        finishedAt: new Date("2025-02-01T00:00:00Z"),
        previousFinishedAt: [new Date("2023-01-10T00:00:00Z"), new Date("2024-03-01T00:00:00Z")],
        rereadAt: new Date("2024-12-01T00:00:00Z"),
      }),
    ]);
    expect(lines).toEqual([
      "[7] Dune | finishedAt: 2025-02-01 | previousFinishedAt: 2023-01-10, 2024-03-01 | rereadAt: 2024-12-01",
    ]);
  });
});
