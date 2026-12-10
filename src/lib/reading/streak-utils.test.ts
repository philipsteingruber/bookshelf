import { subDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { calculateStreakUpdate, isToday, isYesterday } from "./streak-utils";

const mockDate = new Date("2026-01-15T12:00:00Z");

describe("streak-utils", () => {
  describe("isToday", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns true for dates on the same day in UTC", () => {
      const date = new Date("2026-01-15T08:00:00Z");
      expect(isToday(date, "UTC")).toBe(true);
    });

    it("returns false for yesterday in UTC", () => {
      const date = subDays(mockDate, 1);
      expect(isToday(date, "UTC")).toBe(false);
    });

    it("returns false for tomorrow in UTC", () => {
      const date = new Date("2026-01-16T08:00:00Z");
      expect(isToday(date, "UTC")).toBe(false);
    });

    it("treats a date that is today in UTC but yesterday in UTC-5 as yesterday there", () => {
      // 2026-01-15T02:00:00Z is still Jan 14 in UTC-5 (America/New_York)
      const date = new Date("2026-01-15T02:00:00Z");
      expect(isToday(date, "UTC")).toBe(true);
      expect(isToday(date, "America/New_York")).toBe(false);
    });

    it("treats a date that is yesterday in UTC but today in a timezone ahead of UTC as today there", () => {
      // 2026-01-14T22:00:00Z is Jan 15 in UTC+5 (Asia/Karachi)
      const date = new Date("2026-01-14T22:00:00Z");
      expect(isToday(date, "UTC")).toBe(false);
      expect(isToday(date, "Asia/Karachi")).toBe(true);
    });

    it("uses UTC as default timezone", () => {
      const date = new Date("2026-01-15T08:00:00Z");
      expect(isToday(date)).toBe(true);
    });
  });

  describe("isYesterday", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns true for dates on yesterday in UTC", () => {
      const date = new Date("2026-01-14T12:00:00Z");
      expect(isYesterday(date, "UTC")).toBe(true);
    });

    it("returns false for today in UTC", () => {
      expect(isYesterday(mockDate, "UTC")).toBe(false);
    });

    it("returns false for two days ago in UTC", () => {
      const date = subDays(mockDate, 2);
      expect(isYesterday(date, "UTC")).toBe(false);
    });

    it("treats a date that is yesterday in UTC but today in another timezone as today there", () => {
      // 2026-01-14T22:00:00Z is Jan 14 in UTC, but Jan 15 in UTC+5
      const date = new Date("2026-01-14T22:00:00Z");
      expect(isYesterday(date, "UTC")).toBe(true);
      expect(isYesterday(date, "Asia/Karachi")).toBe(false);
    });

    it("uses UTC as default timezone", () => {
      const date = new Date("2026-01-14T12:00:00Z");
      expect(isYesterday(date)).toBe(true);
    });
  });

  describe("calculateStreakUpdate", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("starts a new streak when there is no lastReadingDate", () => {
      const result = calculateStreakUpdate(null, 0, "UTC");

      expect(result.newStreak).toBe(1);
      expect(result.shouldUpdate).toBe(true);
    });

    it("returns shouldUpdate=false when lastReadingDate is today", () => {
      const result = calculateStreakUpdate(mockDate, 5, "UTC");

      expect(result.newStreak).toBe(5);
      expect(result.shouldUpdate).toBe(false);
    });

    it("returns incremented streak when lastReadingDate is yesterday", () => {
      const yesterday = subDays(mockDate, 1);
      const result = calculateStreakUpdate(yesterday, 5, "UTC");

      expect(result.newStreak).toBe(6);
      expect(result.shouldUpdate).toBe(true);
    });

    it("restarts the streak when lastReadingDate is older than yesterday", () => {
      const twoDaysAgo = subDays(mockDate, 2);
      const result = calculateStreakUpdate(twoDaysAgo, 10, "UTC");

      expect(result.newStreak).toBe(1);
      expect(result.shouldUpdate).toBe(true);
    });

    it("respects timezone when determining if lastReadingDate is yesterday", () => {
      // 2026-01-14T22:00:00Z is Jan 14 in UTC (yesterday), but Jan 15 in UTC+5 (today)
      const date = new Date("2026-01-14T22:00:00Z");

      // In UTC, this is yesterday, so streak should increment
      const resultUTC = calculateStreakUpdate(date, 5, "UTC");
      expect(resultUTC.newStreak).toBe(6);
      expect(resultUTC.shouldUpdate).toBe(true);

      // In UTC+5, this is today, so shouldUpdate should be false
      const resultKarachi = calculateStreakUpdate(date, 5, "Asia/Karachi");
      expect(resultKarachi.newStreak).toBe(5);
      expect(resultKarachi.shouldUpdate).toBe(false);
    });

    it("uses UTC as default timezone", () => {
      const yesterday = subDays(mockDate, 1);
      const result = calculateStreakUpdate(yesterday, 3);

      expect(result.newStreak).toBe(4);
      expect(result.shouldUpdate).toBe(true);
    });
  });
});
