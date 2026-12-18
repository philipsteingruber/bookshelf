import { describe, expect, it } from "vitest";

import type { BooksPerMonth } from "./books-per-month";
import { buildBooksPerMonth } from "./books-per-month";

type Book = Parameters<typeof buildBooksPerMonth>[0]["books"][number];

const finishedBook = (finishedAt: string, overrides: Partial<Book> = {}): Book => ({
  status: "READ",
  finishedAt: new Date(finishedAt),
  pageCount: 300,
  ...overrides,
});

// Tuesday 2026-03-10
const now = new Date("2026-03-10T12:00:00Z");
const build = (books: Book[], { timezone = "UTC", threshold = 0 } = {}): BooksPerMonth =>
  buildBooksPerMonth({ now, timezone, threshold, books });

const monthOf = (result: BooksPerMonth, month: number): { thisYear: number; lastYear: number } | undefined =>
  result.months.find((entry) => entry.month === month);

describe("buildBooksPerMonth", () => {
  it("returns twelve months, January first", () => {
    expect(build([]).months.map((entry) => entry.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("counts this year's finishes in the month they fall in", () => {
    const result = build([finishedBook("2026-02-01T12:00:00Z"), finishedBook("2026-02-20T12:00:00Z")]);

    expect(monthOf(result, 2)?.thisYear).toBe(2);
  });

  it("counts last year's finishes in the month they fall in", () => {
    const result = build([finishedBook("2025-02-10T12:00:00Z"), finishedBook("2025-11-10T12:00:00Z")]);

    expect([monthOf(result, 2)?.lastYear, monthOf(result, 11)?.lastYear]).toEqual([1, 1]);
  });

  it("leaves out finishes from other years", () => {
    const result = build([finishedBook("2024-02-10T12:00:00Z"), finishedBook("2027-02-10T12:00:00Z")]);

    expect(result.months.every((entry) => entry.thisYear === 0 && entry.lastYear === 0)).toBe(true);
  });

  it("counts only books that meet the Reading Threshold in both years", () => {
    const result = build(
      [
        finishedBook("2026-02-01T12:00:00Z", { pageCount: 99 }),
        finishedBook("2026-02-02T12:00:00Z", { pageCount: 100 }),
        finishedBook("2025-02-01T12:00:00Z", { pageCount: 99 }),
        finishedBook("2025-02-02T12:00:00Z", { pageCount: 100 }),
      ],
      { threshold: 100 },
    );

    expect(monthOf(result, 2)).toMatchObject({ thisYear: 1, lastYear: 1 });
  });

  it("places a finish late on a month's last day in local time in that month although UTC has moved on", () => {
    // 22:30 on January 31 in New York is already February 1 in UTC
    const result = build([finishedBook("2026-02-01T03:30:00Z")], { timezone: "America/New_York" });

    expect([monthOf(result, 1)?.thisYear, monthOf(result, 2)?.thisYear]).toEqual([1, 0]);
  });

  it("places a finish late on the last evening of the year in local time in the old year", () => {
    // 23:30 on December 31, 2025 in New York is already January 1, 2026 in UTC
    const result = build([finishedBook("2026-01-01T04:30:00Z")], { timezone: "America/New_York" });

    expect([monthOf(result, 12)?.lastYear, monthOf(result, 1)?.thisYear]).toEqual([1, 0]);
  });

  it("marks only the current month as partial", () => {
    expect(
      build([])
        .months.filter((entry) => entry.isCurrentMonth)
        .map((entry) => entry.month),
    ).toEqual([3]);
  });

  it("reports last year as having no Finished Books when none meet the threshold", () => {
    const result = build(
      [
        finishedBook("2026-02-01T12:00:00Z"),
        finishedBook("2025-02-01T12:00:00Z", { pageCount: 10 }),
        finishedBook("2025-03-01T12:00:00Z", { status: "DNF" }),
      ],
      { threshold: 100 },
    );

    expect(result.lastYearHasBooks).toBe(false);
  });

  it("reports last year as having Finished Books when there are some", () => {
    expect(build([finishedBook("2025-02-01T12:00:00Z")]).lastYearHasBooks).toBe(true);
  });
});
