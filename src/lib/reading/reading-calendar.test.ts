import { describe, expect, it } from "vitest";

import type { ReadingCalendarBook, ReadingCalendarInput, ReadingCalendarProgress } from "./reading-calendar";
import { buildReadingCalendarDays, withReadingCalendarLevels } from "./reading-calendar";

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
  createdAt: new Date(createdAt),
});

const makeInput = (overrides: Partial<ReadingCalendarInput> = {}): ReadingCalendarInput => ({
  year: 2025,
  timezone: "UTC",
  books: [makeBook()],
  progress: [],
  ...overrides,
});

describe("buildReadingCalendarDays", () => {
  it("credits each entry on its own day with the pages since the book's previous entry", () => {
    const progress = [makeProgress("2025-03-01T12:00:00Z", 25), makeProgress("2025-03-05T12:00:00Z", 50)];

    const result = buildReadingCalendarDays(makeInput({ progress }));

    expect(result).toEqual([
      { date: "2025-03-01", pages: 100, pagesByBook: { 1: 100 } },
      { date: "2025-03-05", pages: 100, pagesByBook: { 1: 100 } },
    ]);
  });

  it("leaves out a day whose only progress is a drop", () => {
    const progress = [makeProgress("2025-03-01T12:00:00Z", 60), makeProgress("2025-03-05T12:00:00Z", 20)];

    const result = buildReadingCalendarDays(makeInput({ progress }));

    expect(result.map((day) => day.date)).toEqual(["2025-03-01"]);
  });

  it("credits reading on from the lower point after a drop", () => {
    const progress = [
      makeProgress("2025-03-01T12:00:00Z", 60),
      makeProgress("2025-03-05T12:00:00Z", 20),
      makeProgress("2025-03-08T12:00:00Z", 30),
    ];

    const result = buildReadingCalendarDays(makeInput({ progress }));

    expect(result.find((day) => day.date === "2025-03-08")?.pages).toBe(40);
  });

  it("credits a READ book's unlogged pages on its finish day", () => {
    const books = [makeBook({ status: "READ", finishedAt: new Date("2025-03-10T12:00:00Z") })];
    const progress = [makeProgress("2025-03-01T12:00:00Z", 60)];

    const result = buildReadingCalendarDays(makeInput({ books, progress }));

    expect(result).toContainEqual({ date: "2025-03-10", pages: 160, pagesByBook: { 1: 160 } });
  });

  it("breaks a day with several books down into each book's pages", () => {
    const books = [makeBook({ id: 1, pageCount: 400 }), makeBook({ id: 2, pageCount: 200 })];
    const progress = [
      makeProgress("2025-03-01T09:00:00Z", 10, 1),
      makeProgress("2025-03-01T12:00:00Z", 50, 2),
      makeProgress("2025-03-01T20:00:00Z", 25, 1),
    ];

    const result = buildReadingCalendarDays(makeInput({ books, progress }));

    expect(result).toEqual([{ date: "2025-03-01", pages: 200, pagesByBook: { 1: 100, 2: 100 } }]);
  });

  it("dates progress by the day it was logged in the reader's timezone", () => {
    const progress = [makeProgress("2025-03-02T03:00:00Z", 50)];

    const result = buildReadingCalendarDays(makeInput({ timezone: "America/New_York", progress }));

    expect(result.map((day) => day.date)).toEqual(["2025-03-01"]);
  });

  it("credits nothing for a book without a page count", () => {
    const books = [makeBook({ pageCount: null })];
    const progress = [makeProgress("2025-03-01T12:00:00Z", 50)];

    const result = buildReadingCalendarDays(makeInput({ books, progress }));

    expect(result).toEqual([]);
  });

  it("credits a book read across New Year with only the pages read within the year", () => {
    const progress = [makeProgress("2024-12-20T12:00:00Z", 30), makeProgress("2025-01-10T12:00:00Z", 80)];

    const result = buildReadingCalendarDays(makeInput({ progress }));

    expect(result).toEqual([{ date: "2025-01-10", pages: 200, pagesByBook: { 1: 200 } }]);
  });

  it("returns no days for a year with no reading", () => {
    const progress = [makeProgress("2024-03-01T12:00:00Z", 50)];

    const result = buildReadingCalendarDays(makeInput({ progress }));

    expect(result).toEqual([]);
  });

  it("orders the days by date", () => {
    const books = [
      makeBook({ id: 1 }),
      makeBook({ id: 2, status: "READ", finishedAt: new Date("2025-02-01T12:00:00Z") }),
    ];
    const progress = [makeProgress("2025-05-01T12:00:00Z", 50, 1)];

    const result = buildReadingCalendarDays(makeInput({ books, progress }));

    expect(result.map((day) => day.date)).toEqual(["2025-02-01", "2025-05-01"]);
  });
});

describe("withReadingCalendarLevels", () => {
  const day = (date: string, pages: number): { date: string; pages: number } => ({ date, pages });

  it("shades each reading day by the quartile of the year's reading days it falls in", () => {
    const days = [10, 20, 30, 40, 50, 60, 70, 80].map((pages, index) => day(`2025-01-0${index + 1}`, pages));

    const result = withReadingCalendarLevels(days);

    expect(result.map((entry) => entry.level)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it("shades a year's only reading day at the darkest level", () => {
    const result = withReadingCalendarLevels([day("2025-06-01", 12)]);

    expect(result).toEqual([{ date: "2025-06-01", pages: 12, level: 4 }]);
  });

  it("returns no days for a year without reading", () => {
    expect(withReadingCalendarLevels([])).toEqual([]);
  });

  it("gives a day without reading level 0", () => {
    const result = withReadingCalendarLevels([day("2025-06-01", 0), day("2025-06-02", 30)]);

    expect(result[0].level).toBe(0);
  });
});
