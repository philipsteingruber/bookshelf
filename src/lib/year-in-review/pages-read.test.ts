import { describe, expect, it } from "vitest";

import type { PagesReadBook, PagesReadInput, PagesReadProgress } from "./pages-read";
import { buildPagesReadStats } from "./pages-read";

const makeBook = (overrides: Partial<PagesReadBook> = {}): PagesReadBook => ({
  id: 1,
  status: "READING",
  pageCount: 400,
  finishedAt: null,
  ...overrides,
});

const makeProgress = (createdAt: string, progress: number, bookId = 1): PagesReadProgress => ({
  bookId,
  progress,
  createdAt: new Date(createdAt),
});

const makeInput = (overrides: Partial<PagesReadInput> = {}): PagesReadInput => ({
  year: 2025,
  settings: { timezone: "UTC" },
  books: [makeBook()],
  progress: [],
  ...overrides,
});

describe("buildPagesReadStats", () => {
  it("sums the pages between successive progress entries dated in the year", () => {
    const progress = [makeProgress("2025-03-01T12:00:00Z", 25), makeProgress("2025-03-05T12:00:00Z", 50)];

    const result = buildPagesReadStats(makeInput({ progress }));

    expect(result.pagesRead.total).toBe(200);
  });

  it("credits a book read across two years with only the pages read within the year", () => {
    const progress = [makeProgress("2024-12-20T12:00:00Z", 30), makeProgress("2025-01-10T12:00:00Z", 80)];

    const result = buildPagesReadStats(makeInput({ progress }));

    expect(result.pagesRead.total).toBe(200);
  });

  it("credits the earlier year with the pages read before the year ended", () => {
    const progress = [makeProgress("2024-12-20T12:00:00Z", 30), makeProgress("2025-01-10T12:00:00Z", 80)];

    const result = buildPagesReadStats(makeInput({ year: 2024, progress }));

    expect(result.pagesRead.total).toBe(120);
  });

  it("credits a finished book's pages after its last logged progress on its finish date", () => {
    const books = [makeBook({ status: "READ", finishedAt: new Date("2025-01-10T12:00:00Z") })];
    const progress = [makeProgress("2024-12-20T12:00:00Z", 60)];

    const result = buildPagesReadStats(makeInput({ books, progress }));

    expect(result.pagesRead.total).toBe(160);
  });

  it("never subtracts pages when progress drops", () => {
    const progress = [makeProgress("2025-03-01T12:00:00Z", 60), makeProgress("2025-03-05T12:00:00Z", 20)];

    const result = buildPagesReadStats(makeInput({ progress }));

    expect(result.pagesRead.total).toBe(240);
  });

  it("reports the month with the most Pages Read as the busiest month", () => {
    const progress = [
      makeProgress("2025-03-01T12:00:00Z", 25),
      makeProgress("2025-07-01T12:00:00Z", 75),
      makeProgress("2025-09-01T12:00:00Z", 90),
    ];

    const result = buildPagesReadStats(makeInput({ progress }));

    expect(result.busiestMonth).toEqual({ month: 7, pages: 200 });
  });

  it("leaves out the busiest month when nothing was read in the year", () => {
    const progress = [makeProgress("2024-03-01T12:00:00Z", 50)];

    const result = buildPagesReadStats(makeInput({ progress }));

    expect(result.busiestMonth).toBeUndefined();
  });

  it("assigns progress to the year it was logged in within the reader's timezone", () => {
    const progress = [makeProgress("2025-01-01T03:00:00Z", 50)];

    const result = buildPagesReadStats(makeInput({ settings: { timezone: "America/New_York" }, progress }));

    expect(result.pagesRead.total).toBe(0);
  });

  it("assigns progress to the month it was logged in within the reader's timezone", () => {
    const progress = [makeProgress("2025-08-01T02:00:00Z", 50)];

    const result = buildPagesReadStats(makeInput({ settings: { timezone: "America/New_York" }, progress }));

    expect(result.busiestMonth?.month).toBe(7);
  });
});
