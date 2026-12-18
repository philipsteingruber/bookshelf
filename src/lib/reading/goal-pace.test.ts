import { describe, expect, it } from "vitest";

import type { GoalPace } from "./goal-pace";
import { buildGoalPace, expandGoalPace } from "./goal-pace";

type Book = Parameters<typeof buildGoalPace>[0]["books"][number];

const finishedBook = (finishedAt: string, overrides: Partial<Book> = {}): Book => ({
  status: "READ",
  finishedAt: new Date(finishedAt),
  pageCount: 300,
  ...overrides,
});

// Tuesday 2026-03-10
const now = new Date("2026-03-10T12:00:00Z");
const build = (
  books: Book[],
  { timezone = "UTC", threshold = 0, at = now }: { timezone?: string; threshold?: number; at?: Date } = {},
): GoalPace => buildGoalPace({ now: at, timezone, threshold, goal: 24, books });

describe("buildGoalPace", () => {
  it("returns the goal, the reader's year and today", () => {
    expect(build([])).toMatchObject({ goal: 24, year: 2026, today: "2026-03-10" });
  });

  it("returns only the days a book was finished, with the running count", () => {
    const { finishedDays } = build([
      finishedBook("2026-02-01T12:00:00Z"),
      finishedBook("2026-02-01T18:00:00Z"),
      finishedBook("2026-02-05T12:00:00Z"),
    ]);

    expect(finishedDays).toEqual([
      { date: "2026-02-01", finished: 2 },
      { date: "2026-02-05", finished: 3 },
    ]);
  });

  it("returns no days when no book was finished", () => {
    expect(build([]).finishedDays).toEqual([]);
  });

  it("counts only books that meet the Reading Threshold", () => {
    const { finishedDays } = build(
      [
        finishedBook("2026-02-01T12:00:00Z", { pageCount: 99 }),
        finishedBook("2026-02-02T12:00:00Z", { pageCount: 100 }),
        finishedBook("2026-02-03T12:00:00Z", { pageCount: null }),
      ],
      { threshold: 100 },
    );

    expect(finishedDays).toEqual([{ date: "2026-02-02", finished: 1 }]);
  });

  it("leaves out books that are not read", () => {
    const { finishedDays } = build([
      finishedBook("2026-02-01T12:00:00Z", { status: "DNF" }),
      finishedBook("2026-02-02T12:00:00Z", { status: "READING" }),
    ]);

    expect(finishedDays).toEqual([]);
  });

  it("leaves out books finished in another year", () => {
    expect(build([finishedBook("2025-12-20T12:00:00Z")]).finishedDays).toEqual([]);
  });

  it("dates a finish on the day it falls in the reader's timezone", () => {
    const { finishedDays } = build([finishedBook("2026-02-01T23:30:00Z")], { timezone: "Europe/Stockholm" });

    expect(finishedDays).toEqual([{ date: "2026-02-02", finished: 1 }]);
  });

  it("counts a finish late on the last evening of the year in local time on the last day of the year", () => {
    const { finishedDays } = build([finishedBook("2026-12-31T22:30:00Z")], {
      timezone: "Europe/Stockholm",
      at: new Date("2026-12-31T22:45:00Z"),
    });

    expect(finishedDays).toEqual([{ date: "2026-12-31", finished: 1 }]);
  });

  it("counts a finish that is already the new year in local time in the new year", () => {
    const { year, finishedDays } = build([finishedBook("2026-12-31T23:30:00Z")], {
      timezone: "Europe/Stockholm",
      at: new Date("2027-01-01T10:00:00Z"),
    });

    expect({ year, finishedDays }).toEqual({ year: 2027, finishedDays: [{ date: "2027-01-01", finished: 1 }] });
  });
});

describe("expandGoalPace", () => {
  const pace = (overrides: Partial<GoalPace> = {}): GoalPace => ({
    year: 2026,
    goal: 73,
    today: "2026-03-10",
    finishedDays: [],
    ...overrides,
  });
  const pointOn = (date: string, goalPace = pace()): ReturnType<typeof expandGoalPace>[number] | undefined =>
    expandGoalPace(goalPace).find((point) => point.date === date);

  it("returns one point per day of the year, starting on the first of January", () => {
    const points = expandGoalPace(pace());

    expect([points.length, points[0].date, points.at(-1)?.date]).toEqual([365, "2026-01-01", "2026-12-31"]);
  });

  it("returns a day more in a leap year", () => {
    expect(expandGoalPace(pace({ year: 2028 }))).toHaveLength(366);
  });

  it("expects the goal scaled by the day of the year on each date", () => {
    expect([pointOn("2026-04-10")?.expected, pointOn("2026-12-31")?.expected]).toEqual([20, 73]);
  });

  it("holds the count between finishes", () => {
    const goalPace = pace({
      finishedDays: [
        { date: "2026-02-01", finished: 2 },
        { date: "2026-02-05", finished: 3 },
      ],
    });

    expect(
      ["2026-01-31", "2026-02-01", "2026-02-04", "2026-02-05"].map((date) => pointOn(date, goalPace)?.finished),
    ).toEqual([0, 2, 2, 3]);
  });

  it("leaves the count empty for days after today", () => {
    const goalPace = pace({ finishedDays: [{ date: "2026-02-01", finished: 1 }] });

    expect([pointOn("2026-03-10", goalPace)?.finished, pointOn("2026-03-11", goalPace)?.finished]).toEqual([1, null]);
  });

  it("puts a point on the drawn line only at the year start, the finish days, and today", () => {
    const goalPace = pace({
      finishedDays: [
        { date: "2026-02-01", finished: 2 },
        { date: "2026-02-05", finished: 3 },
      ],
    });
    const onLine = expandGoalPace(goalPace)
      .filter((point) => point.line !== null)
      .map((point) => [point.date, point.line]);

    expect(onLine).toEqual([
      ["2026-01-01", 0],
      ["2026-02-01", 2],
      ["2026-02-05", 3],
      ["2026-03-10", 3],
    ]);
  });
});
