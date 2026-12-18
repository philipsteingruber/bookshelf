import { describe, expect, it } from "vitest";

import type { ReadingCalendarBook, ReadingCalendarProgress } from "@/lib/reading";

import type { PagesReadInput } from "./pages-read";
import { buildPagesReadStats } from "./pages-read";
import { makeFinishedBooks, makeReviewBook, makeReviewInput, makeReviewProgress } from "./test-fixtures";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS } from "./year-in-review";

const makeBook = (overrides: Partial<ReadingCalendarBook> = {}): ReadingCalendarBook => ({
  id: 1,
  status: "READING",
  pageCount: 400,
  finishedAt: null,
  ...overrides,
});

const makeProgress = (createdAt: string, progress: number, bookId = 1): ReadingCalendarProgress => ({
  bookId,
  progress,
  kind: "PROGRESS",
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

  it("assigns progress to the month it was logged in within the reader's timezone", () => {
    const progress = [makeProgress("2025-08-01T02:00:00Z", 50)];

    const result = buildPagesReadStats(makeInput({ settings: { timezone: "America/New_York" }, progress }));

    expect(result.busiestMonth?.month).toBe(7);
  });
});

describe("buildYearInReview", () => {
  it("counts Pages Read from books below the Reading Threshold", () => {
    const books = [
      ...makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
      makeReviewBook({ id: 99, status: "READING", pageCount: 100, finishedAt: null }),
    ];
    const progress = [
      makeReviewProgress({
        book: { id: 99, pageCount: 100, title: "A Short Book", finishedAt: null, status: "READING" },
        progress: 50,
        createdAt: new Date("2025-04-01T12:00:00Z"),
      }),
    ];

    const result = buildYearInReview(makeReviewInput({ books, progress }));

    expect(result).toMatchObject({ review: { stats: { pagesRead: { total: 1550 } } } });
  });

  it("reports the busiest month by Pages Read", () => {
    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS) }));

    expect(result).toMatchObject({ review: { stats: { busiestMonth: { month: 6 } } } });
  });
});
