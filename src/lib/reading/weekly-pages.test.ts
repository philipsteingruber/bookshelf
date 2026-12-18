import { describe, expect, it } from "vitest";

import type { ReadingCalendarBook, ReadingCalendarProgress } from "./reading-calendar";
import type { WeeklyPages } from "./weekly-pages";
import { buildWeeklyPages } from "./weekly-pages";

const book: ReadingCalendarBook = { id: 1, status: "READING", pageCount: 1000, finishedAt: null };

/** Progress entries of the one book, each adding `pages` pages (a 1000-page book: 0.1% per page). */
const readingOn = (days: { at: string; pages: number }[]): ReadingCalendarProgress[] => {
  let total = 0;
  return days.map(({ at, pages }) => {
    total += pages;
    return { bookId: 1, progress: total / 10, kind: "PROGRESS", createdAt: new Date(at) };
  });
};

// Tuesday 2026-03-10: the current week starts Monday 2026-03-09
const now = new Date("2026-03-10T12:00:00Z");
const build = (progress: ReadingCalendarProgress[], timezone = "UTC"): WeeklyPages[] =>
  buildWeeklyPages({ now, timezone, books: [book], progress });

describe("buildWeeklyPages", () => {
  it("returns twelve weeks oldest first, ending with the current week", () => {
    const weeks = build([]);

    expect(weeks).toHaveLength(12);
    expect(weeks[0].weekStart).toBe("2025-12-22");
    expect(weeks[11].weekStart).toBe("2026-03-09");
  });

  it("marks only the current week as partial", () => {
    const weeks = build([]);

    expect(weeks.filter((week) => week.isCurrentWeek).map((week) => week.weekStart)).toEqual(["2026-03-09"]);
  });

  it("groups pages into weeks that start on Monday", () => {
    const weeks = build(
      readingOn([
        { at: "2026-03-01T12:00:00Z", pages: 10 }, // Sunday: previous week
        { at: "2026-03-02T12:00:00Z", pages: 20 }, // Monday: starts a week
        { at: "2026-03-08T12:00:00Z", pages: 30 }, // Sunday: still that week
      ]),
    );

    expect(weeks.find((week) => week.weekStart === "2026-02-23")?.pages).toBe(10);
    expect(weeks.find((week) => week.weekStart === "2026-03-02")?.pages).toBe(50);
  });

  it("splits reading either side of Sunday midnight in the reader's timezone", () => {
    // 23:30 Sunday and 00:30 Monday in Stockholm (UTC+1 in March before DST)
    const weeks = build(
      readingOn([
        { at: "2026-03-08T22:30:00Z", pages: 10 },
        { at: "2026-03-08T23:30:00Z", pages: 20 },
      ]),
      "Europe/Stockholm",
    );

    expect(weeks.find((week) => week.weekStart === "2026-03-02")?.pages).toBe(10);
    expect(weeks.find((week) => week.weekStart === "2026-03-09")?.pages).toBe(20);
  });

  it("leaves weeks with no reading at zero pages", () => {
    expect(build([]).every((week) => week.pages === 0)).toBe(true);
  });

  it("averages a week with the three weeks before it", () => {
    const weeks = build(
      readingOn([
        { at: "2026-02-10T12:00:00Z", pages: 10 },
        { at: "2026-02-17T12:00:00Z", pages: 20 },
        { at: "2026-02-24T12:00:00Z", pages: 30 },
        { at: "2026-03-03T12:00:00Z", pages: 40 },
      ]),
    );

    expect(weeks.find((week) => week.weekStart === "2026-03-02")?.rollingAverage).toBe(25);
  });

  it("leaves the current week out of the rolling average", () => {
    expect(build([])[11].rollingAverage).toBeNull();
  });

  it("averages the first shown week with the three weeks before the chart's range", () => {
    // The first shown week starts 2025-12-22, so the weeks before it start 2025-12-01, -08 and -15
    const weeks = build(
      readingOn([
        { at: "2025-12-02T12:00:00Z", pages: 10 },
        { at: "2025-12-09T12:00:00Z", pages: 20 },
        { at: "2025-12-16T12:00:00Z", pages: 30 },
        { at: "2025-12-23T12:00:00Z", pages: 40 },
      ]),
    );

    expect(weeks[0].rollingAverage).toBe(25);
  });

  it("gives every week but the current one a rolling average", () => {
    expect(build([]).map((week) => week.rollingAverage === null)).toEqual([...Array<boolean>(11).fill(false), true]);
  });

  it("credits pages read again after a Restart", () => {
    const progress: ReadingCalendarProgress[] = [
      { bookId: 1, progress: 50, kind: "PROGRESS", createdAt: new Date("2026-03-03T12:00:00Z") },
      { bookId: 1, progress: 0, kind: "RESTART", createdAt: new Date("2026-03-04T12:00:00Z") },
      { bookId: 1, progress: 20, kind: "PROGRESS", createdAt: new Date("2026-03-05T12:00:00Z") },
    ];

    expect(build(progress).find((week) => week.weekStart === "2026-03-02")?.pages).toBe(700);
  });
});
