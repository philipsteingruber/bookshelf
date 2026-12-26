import { addDays, addMonths, addWeeks, startOfDay, subDays, subHours, subMonths, subYears } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  aggregateByDay,
  calculateAveragePace,
  ensureZeroBaseline,
  estimateCompletion,
  formatEstimatedDate,
  formatRelativeDateCompact,
  projectProgress,
} from "@/lib/reading";
import { createFakeReadingProgressWithProgressSinceLast } from "@/lib/test-utils";
import type { ReadingProgressWithProgressSinceLast } from "@/lib/types";

const mockDate = new Date("2026-01-15T12:00:00");

describe("chartUtils", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(mockDate);
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("aggregateByDay", () => {
    it("returns empty array when given empty input", () => {
      const result = aggregateByDay([]);

      expect(result.length).toEqual(0);
    });

    it("keeps latest entry when multiple entries exist on same day", () => {
      const firstReadingProgress = createFakeReadingProgressWithProgressSinceLast({
        createdAt: subHours(new Date(), 1),
        progress: 10,
        progressSinceLast: 10,
      });
      const secondReadingProgress = createFakeReadingProgressWithProgressSinceLast({
        createdAt: new Date(),
        progress: 20,
        progressSinceLast: 10,
      });

      const result = aggregateByDay([firstReadingProgress, secondReadingProgress]);

      expect(result[0].progress).toEqual(20);
      expect(result.length).toEqual(1);
    });

    it("sorts entries by date (oldest to newest)", () => {
      const firstReadingProgress = createFakeReadingProgressWithProgressSinceLast({
        createdAt: subDays(new Date(), 1),
      });
      const secondReadingProgress = createFakeReadingProgressWithProgressSinceLast({
        createdAt: new Date(),
      });

      const result = aggregateByDay([secondReadingProgress, firstReadingProgress]);

      expect(result[0].createdAt.getTime()).toBeLessThan(result[1].createdAt.getTime());
      expect(result.length).toEqual(2);
    });

    it("groups entries by local day when timezone spans a UTC day boundary", () => {
      // Both entries are 2026-01-15 in EST, but on different UTC days
      // entry1: 2026-01-15 11 PM EST = 2026-01-16 04:00 UTC
      // entry2: 2026-01-15 10 PM EST = 2026-01-16 03:00 UTC (earlier on same local day)
      const entry1 = createFakeReadingProgressWithProgressSinceLast({
        createdAt: new Date("2026-01-16T04:00:00Z"),
        progress: 80,
        progressSinceLast: 20,
      });
      const entry2 = createFakeReadingProgressWithProgressSinceLast({
        createdAt: new Date("2026-01-16T03:00:00Z"),
        progress: 60,
        progressSinceLast: 20,
      });

      const result = aggregateByDay([entry1, entry2], "America/New_York");

      // Both entries are on Jan 15 in EST, so they should collapse into one entry
      expect(result.length).toEqual(1);
      // Keeps the latest entry (entry1 is later)
      expect(result[0].progress).toEqual(80);
    });
  });

  describe("calculateAveragePace", () => {
    const entryAt = (createdAt: Date, progress: number): ReadingProgressWithProgressSinceLast =>
      createFakeReadingProgressWithProgressSinceLast({ createdAt, progress });

    it("averages the progress gained since the first day over the days since then", () => {
      const pace = calculateAveragePace(
        [entryAt(subDays(new Date(), 2), 10), entryAt(subDays(new Date(), 1), 20), entryAt(new Date(), 30)],
        "UTC",
      );

      expect(pace).toBe(10);
    });

    it("measures from the end of the first day when that day has several entries", () => {
      const firstDay = subDays(new Date(), 1);

      const pace = calculateAveragePace(
        [entryAt(subHours(firstDay, 2), 5), entryAt(firstDay, 20), entryAt(new Date(), 30)],
        "UTC",
      );

      expect(pace).toBe(10);
    });

    it("counts calendar days instead of elapsed hours", () => {
      const pace = calculateAveragePace(
        [entryAt(new Date("2026-01-13T23:00:00Z"), 10), entryAt(new Date("2026-01-14T08:00:00Z"), 30)],
        "UTC",
      );

      expect(pace).toBe(20);
    });

    it("counts the days in the reader's timezone", () => {
      // Late evening on Jan 1 and midday on Jan 2 in Los Angeles, but both on Jan 2 in UTC
      const pace = calculateAveragePace(
        [entryAt(new Date("2026-01-02T07:00:00Z"), 10), entryAt(new Date("2026-01-02T20:00:00Z"), 30)],
        "America/Los_Angeles",
      );

      expect(pace).toBe(20);
    });

    it("is zero when no progress was gained since the first day", () => {
      expect(calculateAveragePace([entryAt(subDays(new Date(), 1), 30), entryAt(new Date(), 30)], "UTC")).toBe(0);
    });

    it("is zero when all entries are from one day", () => {
      expect(calculateAveragePace([entryAt(subHours(new Date(), 2), 10), entryAt(new Date(), 30)], "UTC")).toBe(0);
    });

    it("is zero without any entries", () => {
      expect(calculateAveragePace([], "UTC")).toBe(0);
    });
  });

  describe("estimateCompletion", () => {
    it("counts the days left at the given pace from today", () => {
      expect(estimateCompletion(50, 10)).toEqual({ daysRemaining: 5, estimatedDate: new Date("2026-01-20T00:00:00") });
    });

    it("rounds a part of a day up to a whole one", () => {
      expect(estimateCompletion(50, 20)?.daysRemaining).toBe(3);
    });

    it("adds no extra day for a floating-point remainder", () => {
      // 41% left at 41% per 7 days divides to 7.000000000000001
      expect(estimateCompletion(59, 41 / 7)?.daysRemaining).toBe(7);
    });

    it("gives no estimate without a pace", () => {
      expect(estimateCompletion(50, 0)).toBeNull();
    });

    it("gives no estimate for a negative pace", () => {
      expect(estimateCompletion(50, -1)).toBeNull();
    });

    it("gives no estimate for a finished book", () => {
      expect(estimateCompletion(100, 20)).toBeNull();
    });
  });

  describe("projectProgress", () => {
    it("climbs from tomorrow when the last entry is from today", () => {
      expect(projectProgress(80, 10, new Date())).toEqual([
        { date: new Date("2026-01-16T00:00:00"), progress: 90 },
        { date: new Date("2026-01-17T00:00:00"), progress: 100 },
      ]);
    });

    it("stays flat from an older last entry until today", () => {
      const [firstPoint] = projectProgress(80, 10, subDays(new Date(), 5));

      expect(firstPoint).toEqual({ date: new Date("2026-01-15T00:00:00"), progress: 80 });
    });

    it("reaches 100% on the estimated finish date after days without reading", () => {
      const projection = projectProgress(23, 9, subDays(new Date(), 3));

      expect(projection.at(-1)).toEqual({ date: estimateCompletion(23, 9)?.estimatedDate, progress: 100 });
    });

    it("stops short of 100% when the finish lies beyond the projected days", () => {
      expect(projectProgress(20, 1, new Date()).at(-1)).toEqual({
        date: new Date("2026-01-29T00:00:00"),
        progress: 34,
      });
    });

    it("is empty without an estimate", () => {
      expect(projectProgress(100, 10, subDays(new Date(), 5))).toEqual([]);
    });
  });

  describe("formatRelativeDateCompact", () => {
    it("returns 'Today' for current date", () => {
      expect(formatRelativeDateCompact(new Date())).toEqual("Today");
    });

    it("returns 'Yesterday' for previous day", () => {
      expect(formatRelativeDateCompact(subDays(new Date(), 1))).toEqual("Yesterday");
    });

    it("returns '#d ago' for previous week", () => {
      expect(formatRelativeDateCompact(subDays(new Date(), 5))).toEqual("5d ago");
    });

    it("returns formatted date for older dates", () => {
      expect(formatRelativeDateCompact(subMonths(new Date("2025-08-05"), 2))).toEqual("Jun 5");
    });

    it("returns 'Tomorrow' for next day", () => {
      expect(formatRelativeDateCompact(addDays(new Date(), 1))).toEqual("Tomorrow");
    });

    it("returns '+#d' for dates within next week", () => {
      expect(formatRelativeDateCompact(addDays(new Date(), 5))).toEqual("+5d");
    });

    it("returns '+#w' for dates within next month", () => {
      expect(formatRelativeDateCompact(addWeeks(new Date(), 2))).toEqual("+2w");
    });

    it("returns formatted date for future dates beyond a month", () => {
      expect(formatRelativeDateCompact(addMonths(new Date(), 2))).toEqual("Mar 15");
    });
  });

  describe("formatEstimatedDate", () => {
    it("includes year when estimated date is in different year", () => {
      expect(formatEstimatedDate(subYears(new Date(), 1))).toContain(new Date().getFullYear() - 1);
    });

    it("formats the date as month and day", () => {
      expect(formatEstimatedDate(new Date("2026-01-15"))).toEqual("January 15");
    });
  });

  describe("ensureZeroBaseline", () => {
    it("returns empty array when given empty input", () => {
      const result = ensureZeroBaseline([]);

      expect(result).toEqual([]);
    });

    it("returns unchanged array when first entry is already at 0%", () => {
      const firstReadingProgress = createFakeReadingProgressWithProgressSinceLast({ progress: 0 });
      const secondReadingProgress = createFakeReadingProgressWithProgressSinceLast({ progress: 5 });

      const result = ensureZeroBaseline([firstReadingProgress, secondReadingProgress]);

      expect(result).toEqual([firstReadingProgress, secondReadingProgress]);
    });

    it("prepends synthetic 0% entry when first entry is above 0%", () => {
      const firstReadingProgress = createFakeReadingProgressWithProgressSinceLast({ progress: 5 });

      const result = ensureZeroBaseline([firstReadingProgress]);

      expect(result.length).toEqual(2);
      expect(result[0].progress).toEqual(0);
      expect(result[1].progress).toEqual(firstReadingProgress.progress);
    });

    it("sets synthetic entry date to start of first entry's day", () => {
      const firstReadingProgress = createFakeReadingProgressWithProgressSinceLast({ progress: 5 });

      const result = ensureZeroBaseline([firstReadingProgress]);

      expect(result[0].createdAt).toEqual(startOfDay(result[1].createdAt));
    });
  });
});
