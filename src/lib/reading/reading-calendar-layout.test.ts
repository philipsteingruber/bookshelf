import { describe, expect, it } from "vitest";

import { buildReadingCalendarWeeks, monthIndexOfDateKey, moveReadingCalendarFocus } from "./reading-calendar-layout";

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

describe("monthIndexOfDateKey", () => {
  it("counts January as month zero", () => {
    expect(monthIndexOfDateKey("2026-01-31")).toBe(0);
  });

  it("counts December as month eleven", () => {
    expect(monthIndexOfDateKey("2026-12-01")).toBe(11);
  });
});

describe("moveReadingCalendarFocus", () => {
  // 2026: Wednesday 4 February, with today on Friday 6 March
  const bounds = { year: 2026, lastDate: "2026-03-06" };

  it("moves to the same weekday of the next week on the right arrow", () => {
    expect(moveReadingCalendarFocus("2026-02-04", "ArrowRight", bounds)).toBe("2026-02-11");
  });

  it("moves to the same weekday of the previous week on the left arrow", () => {
    expect(moveReadingCalendarFocus("2026-02-04", "ArrowLeft", bounds)).toBe("2026-01-28");
  });

  it("moves to the next day on the down arrow", () => {
    expect(moveReadingCalendarFocus("2026-02-04", "ArrowDown", bounds)).toBe("2026-02-05");
  });

  it("moves to the previous day on the up arrow", () => {
    expect(moveReadingCalendarFocus("2026-02-04", "ArrowUp", bounds)).toBe("2026-02-03");
  });

  it("moves across a month boundary", () => {
    expect(moveReadingCalendarFocus("2026-01-31", "ArrowDown", bounds)).toBe("2026-02-01");
  });

  it("moves to the year's first day on Home", () => {
    expect(moveReadingCalendarFocus("2026-02-04", "Home", bounds)).toBe("2026-01-01");
  });

  it("moves to the last day that can be focused on End", () => {
    expect(moveReadingCalendarFocus("2026-02-04", "End", bounds)).toBe("2026-03-06");
  });

  it("stays put rather than moving before the year's first day", () => {
    expect(moveReadingCalendarFocus("2026-01-03", "ArrowLeft", bounds)).toBe("2026-01-03");
  });

  it("stays put rather than moving onto a day not yet come", () => {
    expect(moveReadingCalendarFocus("2026-03-02", "ArrowRight", bounds)).toBe("2026-03-02");
  });

  it("stays put rather than moving past the year's last day", () => {
    expect(moveReadingCalendarFocus("2025-12-31", "ArrowDown", { year: 2025, lastDate: "2025-12-31" })).toBe(
      "2025-12-31",
    );
  });

  it("ignores keys that don't move around the calendar", () => {
    expect(moveReadingCalendarFocus("2026-02-04", "Enter", bounds)).toBeNull();
  });
});
