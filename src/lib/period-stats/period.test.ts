import { describe, expect, it } from "vitest";

import { periodSelectionSchema, resolvePeriod } from "./period";

const today = "2026-12-20";

describe("resolvePeriod", () => {
  it("runs This year from New Year's Day to today", () => {
    expect(resolvePeriod("this-year", { today, earliest: null })).toEqual({ from: "2026-01-01", to: today });
  });

  it("runs the last-year preset from the day after the same date a year ago to today", () => {
    expect(resolvePeriod("last-12-months", { today, earliest: null })).toEqual({ from: "2025-12-21", to: today });
  });

  it("runs All time from the earliest reading day to today", () => {
    expect(resolvePeriod("all-time", { today, earliest: "2019-03-04" })).toEqual({ from: "2019-03-04", to: today });
  });

  it("runs All time over today alone when there is no reading", () => {
    expect(resolvePeriod("all-time", { today, earliest: null })).toEqual({ from: today, to: today });
  });

  it("covers a past calendar year from its first to its last day", () => {
    expect(resolvePeriod(2024, { today, earliest: null })).toEqual({ from: "2024-01-01", to: "2024-12-31" });
  });

  it("keeps a custom range as chosen", () => {
    const range = { from: "2025-02-03", to: "2025-04-05" };

    expect(resolvePeriod(range, { today, earliest: null })).toEqual(range);
  });

  it("cuts a custom range off at today", () => {
    expect(resolvePeriod({ from: "2026-11-01", to: "2027-01-31" }, { today, earliest: null })).toEqual({
      from: "2026-11-01",
      to: today,
    });
  });
});

describe("resolvePeriod past today", () => {
  it("shrinks a year that hasn't started to today", () => {
    expect(resolvePeriod(2030, { today, earliest: null })).toEqual({ from: today, to: today });
  });

  it("shrinks a custom range that lies wholly after today to today", () => {
    expect(resolvePeriod({ from: "2027-02-01", to: "2027-03-01" }, { today, earliest: null })).toEqual({
      from: today,
      to: today,
    });
  });
});

describe("periodSelectionSchema", () => {
  it("rejects a custom range whose first day is after its last day", () => {
    expect(periodSelectionSchema.safeParse({ from: "2025-04-05", to: "2025-02-03" }).success).toBe(false);
  });

  it("accepts a custom range of a single day", () => {
    expect(periodSelectionSchema.safeParse({ from: "2025-04-05", to: "2025-04-05" }).success).toBe(true);
  });

  it("rejects a day that isn't on the calendar", () => {
    expect(periodSelectionSchema.safeParse({ from: "2025-02-30", to: "2025-03-01" }).success).toBe(false);
  });
});
