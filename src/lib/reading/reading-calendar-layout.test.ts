import { describe, expect, it } from "vitest";

import { buildReadingCalendarWeeks } from "./reading-calendar-layout";

describe("buildReadingCalendarWeeks", () => {
  it("starts each week on Monday", () => {
    // 5 January 2026 is a Monday
    const { weeks } = buildReadingCalendarWeeks(2026);

    expect(weeks[1][0]).toBe("2026-01-05");
  });

  it("leaves the days before the year's first day empty", () => {
    // 1 January 2026 is a Thursday
    const { weeks } = buildReadingCalendarWeeks(2026);

    expect(weeks[0].slice(0, 3)).toEqual([null, null, null]);
  });

  it("leaves the days after the year's last day empty", () => {
    // 31 December 2026 is a Thursday
    const { weeks } = buildReadingCalendarWeeks(2026);

    expect(weeks.at(-1)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null, null]);
  });

  it("lays out every day of the year once", () => {
    const { weeks } = buildReadingCalendarWeeks(2024);

    expect(weeks.flat().filter((date) => date !== null)).toHaveLength(366);
  });

  it("spans an extra week when a leap year starts on a Sunday", () => {
    // 2012 started on a Sunday and ended on a Monday
    const { weeks } = buildReadingCalendarWeeks(2012);

    expect(weeks).toHaveLength(54);
  });

  it("labels each month at the week holding its first day", () => {
    const { months } = buildReadingCalendarWeeks(2026);

    expect(months.slice(0, 3)).toEqual([
      { label: "Jan", weekIndex: 0 },
      { label: "Feb", weekIndex: 4 },
      { label: "Mar", weekIndex: 8 },
    ]);
  });
});
