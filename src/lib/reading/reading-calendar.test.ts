import { describe, expect, it } from "vitest";

import type { ReadingCalendarBook, ReadingCalendarInput, ReadingCalendarProgress } from "./reading-calendar";
import {
  buildCurrentYearReadingCalendar,
  buildReadingCalendarDays,
  calculatePagesReadByYear,
  sumPagesRead,
  withReadingCalendarLevels,
} from "./reading-calendar";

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

  const restartedProgress = (): ReadingCalendarProgress[] => [
    makeProgress("2025-03-01T12:00:00Z", 60),
    { ...makeProgress("2025-04-01T12:00:00Z", 0), kind: "RESTART" },
    makeProgress("2025-04-03T12:00:00Z", 10),
  ];

  it("credits pages read again after a Restart from zero", () => {
    const result = buildReadingCalendarDays(makeInput({ progress: restartedProgress() }));

    expect(result.find((day) => day.date === "2025-04-03")?.pages).toBe(40);
  });

  it("leaves out the day of a Restart", () => {
    const result = buildReadingCalendarDays(makeInput({ progress: restartedProgress() }));

    expect(result.map((day) => day.date)).toEqual(["2025-03-01", "2025-04-03"]);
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

  it("keeps days tied at the bottom of the year in the lightest level", () => {
    const days = [10, 10, 10, 10, 50].map((pages, index) => day(`2025-01-0${index + 1}`, pages));

    const result = withReadingCalendarLevels(days);

    expect(result.map((entry) => entry.level)).toEqual([1, 1, 1, 1, 4]);
  });

  it("shades every reading day darkest when they all have the same pages", () => {
    const days = [25, 25, 25].map((pages, index) => day(`2025-01-0${index + 1}`, pages));

    const result = withReadingCalendarLevels(days);

    expect(result.map((entry) => entry.level)).toEqual([4, 4, 4]);
  });

  it("leaves a day without reading unshaded", () => {
    const result = withReadingCalendarLevels([day("2025-06-01", 0), day("2025-06-02", 30)]);

    expect(result[0].level).toBe(0);
  });
});

describe("buildCurrentYearReadingCalendar", () => {
  const titledBook = (id: number, title: string): ReadingCalendarBook & { title: string } => ({
    ...makeBook({ id, pageCount: 100 }),
    title,
  });

  it("takes the year from the current time in the reader's timezone", () => {
    // 01:00 UTC on 1 January 2026 is still 31 December 2025 in New York
    const result = buildCurrentYearReadingCalendar({
      now: new Date("2026-01-01T01:00:00Z"),
      timezone: "America/New_York",
      books: [],
      progress: [],
    });

    expect(result.year).toBe(2025);
  });

  it("dates today in the reader's timezone", () => {
    const result = buildCurrentYearReadingCalendar({
      now: new Date("2026-01-01T01:00:00Z"),
      timezone: "America/New_York",
      books: [],
      progress: [],
    });

    expect(result.today).toBe("2025-12-31");
  });

  it("names each book read on a day alongside the pages read in it", () => {
    const result = buildCurrentYearReadingCalendar({
      now: new Date("2026-03-10T12:00:00Z"),
      timezone: "UTC",
      books: [titledBook(1, "Dune"), titledBook(2, "Emma")],
      progress: [makeProgress("2026-02-01T09:00:00Z", 20, 1), makeProgress("2026-02-01T21:00:00Z", 5, 2)],
    });

    expect(result.days[0].books).toEqual([
      { id: 1, title: "Dune", pages: 20 },
      { id: 2, title: "Emma", pages: 5 },
    ]);
  });

  it("shades each reading day relative to the year's other reading days", () => {
    const result = buildCurrentYearReadingCalendar({
      now: new Date("2026-03-10T12:00:00Z"),
      timezone: "UTC",
      books: [titledBook(1, "Dune")],
      progress: [makeProgress("2026-02-01T12:00:00Z", 10), makeProgress("2026-02-02T12:00:00Z", 60)],
    });

    expect(result.days.map((day) => day.level)).toEqual([1, 4]);
  });
});

describe("sumPagesRead", () => {
  it("adds up the pages of every Reading Calendar day", () => {
    const days = [
      { date: "2025-03-01", pages: 40, pagesByBook: { 1: 40 } },
      { date: "2025-03-02", pages: 25, pagesByBook: { 1: 10, 2: 15 } },
    ];

    expect(sumPagesRead(days)).toBe(65);
  });

  it("returns 0 for a year without reading days", () => {
    expect(sumPagesRead([])).toBe(0);
  });
});

describe("calculatePagesReadByYear", () => {
  const now = new Date("2026-03-10T12:00:00Z");

  it("reports each year's Pages Read as the sum of its Reading Calendar days", () => {
    const progress = [makeProgress("2025-11-01T12:00:00Z", 10), makeProgress("2026-02-01T12:00:00Z", 35)];

    const result = calculatePagesReadByYear({ now, timezone: "UTC", books: [makeBook({ pageCount: 100 })], progress });

    expect(result).toEqual([
      { year: 2026, pages: 25 },
      { year: 2025, pages: 10 },
    ]);
  });

  it("reports the year a READ book was finished in even without progress logged that year", () => {
    const books = [makeBook({ pageCount: 100, status: "READ", finishedAt: new Date("2024-05-01T12:00:00Z") })];

    const result = calculatePagesReadByYear({ now, timezone: "UTC", books, progress: [] });

    expect(result).toContainEqual({ year: 2024, pages: 100 });
  });

  it("leaves out a year whose only entry is an Abandonment", () => {
    const progress = [
      makeProgress("2024-11-01T12:00:00Z", 10),
      { ...makeProgress("2025-02-01T12:00:00Z", 10), kind: "ABANDONMENT" as const },
    ];

    const result = calculatePagesReadByYear({ now, timezone: "UTC", books: [makeBook({ pageCount: 100 })], progress });

    expect(result.map(({ year }) => year)).toEqual([2026, 2024]);
  });

  it("leaves out a year whose only entry is a Restart", () => {
    const progress = [
      makeProgress("2024-11-01T12:00:00Z", 10),
      { ...makeProgress("2025-02-01T12:00:00Z", 0), kind: "RESTART" as const },
    ];

    const result = calculatePagesReadByYear({ now, timezone: "UTC", books: [makeBook({ pageCount: 100 })], progress });

    expect(result.map(({ year }) => year)).toEqual([2026, 2024]);
  });

  it("credits a year with the pages read again after a Restart in it", () => {
    const progress = [
      makeProgress("2024-11-01T12:00:00Z", 60),
      { ...makeProgress("2025-02-01T12:00:00Z", 0), kind: "RESTART" as const },
      makeProgress("2025-02-03T12:00:00Z", 20),
    ];

    const result = calculatePagesReadByYear({ now, timezone: "UTC", books: [makeBook({ pageCount: 100 })], progress });

    expect(result).toContainEqual({ year: 2025, pages: 20 });
  });

  it("reports the current year with no Pages Read before any reading in it", () => {
    const result = calculatePagesReadByYear({ now, timezone: "UTC", books: [], progress: [] });

    expect(result).toEqual([{ year: 2026, pages: 0 }]);
  });

  it("takes the current year from the reader's timezone", () => {
    // 06:00 on 1 January 2027 in Auckland while UTC is still on 31 December 2026
    const newYearsMorning = new Date("2026-12-31T17:00:00Z");

    const result = calculatePagesReadByYear({
      now: newYearsMorning,
      timezone: "Pacific/Auckland",
      books: [],
      progress: [],
    });

    expect(result).toEqual([{ year: 2027, pages: 0 }]);
  });
});
