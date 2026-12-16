import { startOfDay, subDays, subYears } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { READING_GOAL_DEFAULT_THRESHOLD } from "@/lib/constants";
import { createFakeBook, createFakeReadingProgress, createFakeReadingProgressWithBook } from "@/lib/test-utils";
import type {
  DailyStats,
  OverallStats,
  ReadingProgressWithBook,
  ReadingStats,
  StreakDetails,
  WeeklyStats,
} from "@/lib/types";

import { buildReadingCalendarDays, sumPagesRead } from "./reading-calendar";
import {
  calculateDailyStats,
  calculateOverallStats,
  calculatePagesForBook,
  calculateReadingStats,
  calculateStreakDetails,
  calculateWeeklyStats,
  calculateYearlyStats,
  getQualifyingDays,
  getYearPositionInTimezone,
  transformProgressHistory,
} from "./reading-stats-utils";

const mockDate = new Date("2026-01-15T12:00:00");

const restartedBook = createFakeBook({ id: 1, pageCount: 100, status: "READING", finishedAt: null });

/** Entries on a 100-page book (one page per percent), as [ISO date, progress, kind]. */
const restartedBookProgress = (
  entries: [string, number, ReadingProgressWithBook["kind"]?][],
): ReadingProgressWithBook[] =>
  entries.map(([createdAt, progress, kind = "PROGRESS"]) =>
    createFakeReadingProgressWithBook({ book: restartedBook, progress, kind, createdAt: new Date(createdAt) }),
  );

/** Read to 60%, restarted five days later, then read to 10% two days after that. */
const readRestartedAndReadAgain = (): ReadingProgressWithBook[] =>
  restartedBookProgress([
    ["2026-01-05T12:00:00Z", 60],
    ["2026-01-10T12:00:00Z", 0, "RESTART"],
    ["2026-01-12T12:00:00Z", 10],
  ]);

describe("reading-stats-utils", () => {
  describe("calculateStreakDetails", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
      vi.clearAllMocks();
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    it("returns zero streak when given an empty array", () => {
      const result = calculateStreakDetails([], 0, "UTC", mockDate);

      expect(result).toEqual({
        currentStreak: 0,
        longestStreak: 0,
        isActiveToday: false,
        streakStart: null,
      } satisfies StreakDetails);
    });

    it("sets isActiveToday when there is reading activity today", () => {
      const readingProgress = createFakeReadingProgressWithBook({
        createdAt: new Date(),
      });

      const result = calculateStreakDetails([readingProgress], 0, "UTC", mockDate);

      expect(result.isActiveToday).toEqual(true);
    });

    it("calculates current streak when active today", () => {
      const readingProgress = createFakeReadingProgressWithBook({
        createdAt: new Date(),
      });

      const result = calculateStreakDetails([readingProgress], 0, "UTC", mockDate);

      expect(result.currentStreak).toEqual(1);
    });

    it("calculates current streak when active yesterday", () => {
      const readingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 1),
      });

      const result = calculateStreakDetails([readingProgress], 0, "UTC", mockDate);

      expect(result.currentStreak).toEqual(1);
      expect(result.isActiveToday).toEqual(false);
    });

    it("returns zero current streak when last activity was before yesterday", () => {
      const readingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 3),
      });

      const result = calculateStreakDetails([readingProgress], 0, "UTC", mockDate);

      expect(result.currentStreak).toEqual(0);
      expect(result.isActiveToday).toEqual(false);
    });

    it("handles single day activity", () => {
      const readingProgress = createFakeReadingProgressWithBook({
        createdAt: new Date(),
      });

      const result = calculateStreakDetails([readingProgress], 0, "UTC", mockDate);

      expect(result.currentStreak).toEqual(1);
      expect(result.longestStreak).toEqual(1);
    });

    it("counts consecutive reading days as one streak", () => {
      const firstReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 2),
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 1),
      });
      const thirdReadingProgress = createFakeReadingProgressWithBook({
        createdAt: new Date(),
      });

      const result = calculateStreakDetails(
        [firstReadingProgress, secondReadingProgress, thirdReadingProgress],
        0,
        "UTC",
        mockDate,
      );

      expect(result.currentStreak).toEqual(3);
      expect(result.longestStreak).toEqual(3);
      expect(result.isActiveToday).toEqual(true);
      expect(startOfDay(result.streakStart!)).toEqual(startOfDay(subDays(new Date(), 2)));
    });

    it("keeps the longest streak after a later, shorter streak", () => {
      const firstOldReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 7),
      });
      const secondOldReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 6),
      });
      const thirdOldReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 5),
      });

      const firstNewReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 1),
      });
      const secondNewReadingProgress = createFakeReadingProgressWithBook({
        createdAt: new Date(),
      });

      const result = calculateStreakDetails(
        [
          firstOldReadingProgress,
          secondOldReadingProgress,
          thirdOldReadingProgress,
          firstNewReadingProgress,
          secondNewReadingProgress,
        ],
        0,
        "UTC",
        mockDate,
      );

      expect(result.currentStreak).toEqual(2);
      expect(result.longestStreak).toEqual(3);
    });

    it("handles gaps in reading activity", () => {
      const firstOldReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 7),
      });
      const secondOldReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 6),
      });

      const firstNewReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 1),
      });
      const secondNewReadingProgress = createFakeReadingProgressWithBook({
        createdAt: new Date(),
      });

      const result = calculateStreakDetails(
        [firstOldReadingProgress, secondOldReadingProgress, firstNewReadingProgress, secondNewReadingProgress],
        0,
        "UTC",
        mockDate,
      );

      expect(result.currentStreak).toEqual(2);
      expect(result.longestStreak).toEqual(2);
    });

    it("respects minimumPagesForStreak threshold", () => {
      const fakeBook = createFakeBook({ pageCount: 100 });

      // First day: 10 pages (below 30 threshold)
      const firstProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 10,
        createdAt: subDays(new Date(), 2),
      });
      // Second day: 40 pages (above 30 threshold)
      const secondProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 50,
        createdAt: subDays(new Date(), 1),
      });
      // Third day: 50 pages (above 30 threshold)
      const thirdProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 100,
        createdAt: new Date(),
      });

      // With threshold of 30, only day 2 and 3 qualify
      const result = calculateStreakDetails([firstProgress, secondProgress, thirdProgress], 30, "UTC", mockDate);

      expect(result.currentStreak).toEqual(2);
      expect(result.longestStreak).toEqual(2);
    });

    it("groups activity near midnight by the user's timezone for streaks", () => {
      // Test that dates near midnight are grouped correctly based on timezone
      const fakeBook = createFakeBook({ pageCount: 100 });

      // Progress at 2026-01-14T23:00:00Z
      // In UTC: Jan 14
      // In Europe/Paris (UTC+1): Jan 15
      const lateNightProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 50,
        createdAt: new Date("2026-01-14T23:00:00Z"),
      });

      // Progress at 2026-01-15T01:00:00Z
      // In UTC: Jan 15
      // In Europe/Paris (UTC+1): Jan 15
      const earlyMorningProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 100,
        createdAt: new Date("2026-01-15T01:00:00Z"),
      });

      // In UTC, these are on different days (Jan 14 and Jan 15)
      const resultUTC = calculateStreakDetails([lateNightProgress, earlyMorningProgress], 0, "UTC", mockDate);
      expect(resultUTC.longestStreak).toEqual(2);

      // In Europe/Paris, both are on Jan 15 (same day)
      const resultParis = calculateStreakDetails(
        [lateNightProgress, earlyMorningProgress],
        0,
        "Europe/Paris",
        mockDate,
      );
      expect(resultParis.longestStreak).toEqual(1);
    });
  });

  describe("getQualifyingDays", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
      vi.clearAllMocks();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns empty array for empty progress", () => {
      const result = getQualifyingDays([], 0);
      expect(result).toEqual([]);
    });

    it("returns all days when threshold is 0", () => {
      const fakeBook = createFakeBook({ pageCount: 100 });

      const firstProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 10,
        createdAt: subDays(new Date(), 1),
      });
      const secondProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 20,
        createdAt: new Date(),
      });

      const result = getQualifyingDays([firstProgress, secondProgress], 0);
      expect(result.length).toEqual(2);
    });

    it("does not make a day with only an Abandonment entry a reading day", () => {
      const fakeBook = createFakeBook({ pageCount: 100 });
      const reading = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 30,
        createdAt: subDays(new Date(), 1),
      });
      const abandonment = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 30,
        kind: "ABANDONMENT",
        createdAt: new Date(),
      });

      const result = getQualifyingDays([reading, abandonment], 0);

      expect(result).toEqual(["2026-01-14"]);
    });

    it("filters out days below threshold", () => {
      const fakeBook = createFakeBook({ pageCount: 100 });

      // Day 1: 10 pages (below 20 threshold)
      const firstProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 10,
        createdAt: subDays(new Date(), 2),
      });
      // Day 2: 30 pages (above 20 threshold)
      const secondProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 40,
        createdAt: subDays(new Date(), 1),
      });
      // Day 3: 10 pages (below 20 threshold)
      const thirdProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 50,
        createdAt: new Date(),
      });

      const result = getQualifyingDays([firstProgress, secondProgress, thirdProgress], 20);
      expect(result.length).toEqual(1);
    });

    it("returns date keys in YYYY-MM-DD format sorted chronologically", () => {
      const fakeBook = createFakeBook({ pageCount: 100 });

      const firstProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 50,
        createdAt: subDays(new Date(), 2),
      });
      const secondProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 100,
        createdAt: new Date(),
      });

      const result = getQualifyingDays([firstProgress, secondProgress], 0);

      expect(result[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(result[0] < result[1]).toBe(true);
    });

    it("respects timezone when grouping days", () => {
      const fakeBook = createFakeBook({ pageCount: 100 });

      // Progress at 2026-01-14T23:00:00Z
      // In UTC: Jan 14
      // In Europe/Paris (UTC+1): Jan 15
      const progress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 50,
        createdAt: new Date("2026-01-14T23:00:00Z"),
      });

      const resultUTC = getQualifyingDays([progress], 0, "UTC");
      expect(resultUTC[0]).toEqual("2026-01-14");

      const resultParis = getQualifyingDays([progress], 0, "Europe/Paris");
      expect(resultParis[0]).toEqual("2026-01-15");
    });

    it("qualifies a day of reading after a Restart by the pages read from zero", () => {
      const result = getQualifyingDays(readRestartedAndReadAgain(), 10, "UTC");

      expect(result).toEqual(["2026-01-05", "2026-01-12"]);
    });

    it("qualifies reading logged on the day of a Restart by the pages read from zero", () => {
      const progress = restartedBookProgress([
        ["2026-01-05T12:00:00Z", 60],
        ["2026-01-12T08:00:00Z", 0, "RESTART"],
        ["2026-01-12T10:00:00Z", 10],
      ]);

      const result = getQualifyingDays(progress, 10, "UTC");

      expect(result).toEqual(["2026-01-05", "2026-01-12"]);
    });

    it("does not make a day with only a Restart entry a reading day", () => {
      const progress = restartedBookProgress([
        ["2026-01-05T12:00:00Z", 60],
        ["2026-01-10T12:00:00Z", 0, "RESTART"],
      ]);

      const result = getQualifyingDays(progress, 0, "UTC");

      expect(result).toEqual(["2026-01-05"]);
    });
  });
  describe("calculateDailyStats", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
      vi.clearAllMocks();
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    it("returns zero stats when given empty array", () => {
      const result = calculateDailyStats([], "UTC", mockDate);

      expect(result).toEqual({
        averagePagesPerDay: 0,
        pagesToday: 0,
        pagesYesterday: 0,
      } satisfies DailyStats);
    });

    it("returns zero stats when all entries have zero page count", () => {
      const fakeBook = createFakeBook({ pageCount: 0, progress: 0 });
      const readingProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 100,
      });

      const result = calculateDailyStats([readingProgress], "UTC", mockDate);

      expect(result).toEqual({
        averagePagesPerDay: 0,
        pagesToday: 0,
        pagesYesterday: 0,
      } satisfies DailyStats);
    });

    it("calculates pages read today for a single book", () => {
      const fakeBook = createFakeBook();

      const firstReadingProgressWithBook = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 0,
      });
      const secondReadingProgressWithBook = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 100,
      });

      const result = calculateDailyStats(
        [firstReadingProgressWithBook, secondReadingProgressWithBook],
        "UTC",
        mockDate,
      );

      expect(result.pagesToday).toEqual(fakeBook.pageCount);
    });

    it("sums pages read today across multiple books", () => {
      const firstBook = createFakeBook({ id: 1, pageCount: 100 });
      const secondBook = createFakeBook({ id: 2, pageCount: 200 });

      const firstReadingProgressBook1 = createFakeReadingProgressWithBook({
        book: firstBook,
        progress: 0,
      });
      const secondReadingProgressBook1 = createFakeReadingProgressWithBook({
        book: firstBook,
        progress: 100,
      });
      const firstReadingProgressBook2 = createFakeReadingProgressWithBook({
        book: secondBook,
        progress: 0,
      });
      const secondReadingProgressBook2 = createFakeReadingProgressWithBook({
        book: secondBook,
        progress: 100,
      });

      const result = calculateDailyStats(
        [firstReadingProgressBook1, firstReadingProgressBook2, secondReadingProgressBook1, secondReadingProgressBook2],
        "UTC",
        mockDate,
      );

      expect(result.pagesToday).toEqual((firstBook.pageCount ?? 0) + (secondBook.pageCount ?? 0));
    });

    it("calculates average pages per day across multiple days", () => {
      const fakeBook = createFakeBook({ pageCount: 200, progress: 0 });

      const endProgress = 50;

      const firstProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 1),
        book: fakeBook,
      });
      const secondProgress = createFakeReadingProgressWithBook({
        createdAt: new Date(),
        progress: endProgress,
        book: fakeBook,
      });

      const totalPagesRead = (endProgress / 100) * (fakeBook.pageCount ?? 0);
      const activeDays = 2;

      const result = calculateDailyStats([firstProgress, secondProgress], "UTC", mockDate);

      expect(result.averagePagesPerDay).toEqual(totalPagesRead / activeDays);
    });

    it("handles books with zero page count (filter them out)", () => {
      const fakeBookWithPages = createFakeBook({
        id: 1,
        pageCount: 100,
        progress: 0,
      });
      const fakeBookWithoutPages = createFakeBook({
        id: 2,
        pageCount: 0,
        progress: 0,
      });

      const firstReadingProgressBook1 = createFakeReadingProgressWithBook({
        book: fakeBookWithPages,
        progress: 0,
      });
      const secondReadingProgressBook1 = createFakeReadingProgressWithBook({
        book: fakeBookWithPages,
        progress: 100,
      });
      const firstReadingProgressBook2 = createFakeReadingProgressWithBook({
        book: fakeBookWithoutPages,
        progress: 0,
      });
      const secondReadingProgressBook2 = createFakeReadingProgressWithBook({
        book: fakeBookWithoutPages,
        progress: 100,
      });

      const result = calculateDailyStats(
        [firstReadingProgressBook1, firstReadingProgressBook2, secondReadingProgressBook1, secondReadingProgressBook2],
        "UTC",
        mockDate,
      );

      expect(result.pagesToday).toEqual(fakeBookWithPages.pageCount);
    });

    it("handles multiple progress entries for same book on same day", () => {
      const startProgress = 0;
      const endProgress = 20;

      const fakeBook = createFakeBook({ pageCount: 200, progress: 0 });

      const totalPagesRead = ((endProgress - startProgress) / 100) * (fakeBook.pageCount ?? 0);

      const firstReadingProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: (endProgress + startProgress) / 2,
        createdAt: new Date(),
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: endProgress,
        createdAt: new Date(),
      });

      const result = calculateDailyStats([firstReadingProgress, secondReadingProgress], "UTC", mockDate);

      expect(result.pagesToday).toEqual(totalPagesRead);
    });

    it("counts pages from previous day's baseline when starting mid-book", () => {
      const fakeBook = createFakeBook({ progress: 50, pageCount: 200 });

      const firstReadingProgress = createFakeReadingProgressWithBook({
        progress: 50,
        book: fakeBook,
        createdAt: subDays(new Date(), 1),
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        progress: 100,
        book: fakeBook,
        createdAt: new Date(),
      });

      const result = calculateDailyStats([firstReadingProgress, secondReadingProgress], "UTC", mockDate);

      expect(result.pagesToday).toEqual(100);
    });

    it("clamps a negative day to zero pages when progress drops below an old baseline", () => {
      const fakeBook = createFakeBook({ id: 1, pageCount: 300 });
      const firstProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 100,
        createdAt: new Date("2026-01-01T10:00:00Z"),
      });
      // A row well below the old 100% baseline (e.g. after a reset) must
      // not produce a negative page count for this day.
      const secondProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 15,
        createdAt: new Date("2026-02-01T10:00:00Z"),
      });

      const result = calculateDailyStats([firstProgress, secondProgress], "UTC", mockDate);

      expect(result.averagePagesPerDay).toBeGreaterThanOrEqual(0);
    });
  });
  describe("calculateWeeklyStats", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
      vi.clearAllMocks();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns zero stats when given an empty array", () => {
      const result = calculateWeeklyStats([]);

      expect(result).toEqual({
        pagesLastWeek: 0,
        pagesThisWeek: 0,
      } satisfies WeeklyStats);
    });

    it("calculates pages read this week", () => {
      const firstBook = createFakeBook({ id: 1, pageCount: 100, progress: 0 });
      const secondBook = createFakeBook({ id: 2, pageCount: 200, progress: 0 });

      const firstReadingProgress = createFakeReadingProgressWithBook({
        progress: 100,
        book: firstBook,
        createdAt: subDays(new Date(), 1),
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        progress: 100,
        book: secondBook,
        createdAt: new Date(),
      });

      const result = calculateWeeklyStats([firstReadingProgress, secondReadingProgress]);

      expect(result.pagesThisWeek).toEqual((firstBook.pageCount ?? 0) + (secondBook.pageCount ?? 0));
    });

    it("calculates pages read last week", () => {
      const firstBook = createFakeBook({ id: 1, pageCount: 100, progress: 0 });
      const secondBook = createFakeBook({ id: 2, pageCount: 200, progress: 0 });

      const firstReadingProgress = createFakeReadingProgressWithBook({
        progress: 100,
        book: firstBook,
        createdAt: subDays(new Date(), 8),
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        progress: 100,
        book: secondBook,
        createdAt: subDays(new Date(), 7),
      });

      const result = calculateWeeklyStats([firstReadingProgress, secondReadingProgress]);

      expect(result.pagesLastWeek).toEqual((firstBook.pageCount ?? 0) + (secondBook.pageCount ?? 0));
    });

    it("splits pages between weeks at the week boundary", () => {
      const firstBook = createFakeBook({ id: 1, pageCount: 100, progress: 0 });
      const secondBook = createFakeBook({ id: 2, pageCount: 200, progress: 0 });

      const firstReadingProgress = createFakeReadingProgressWithBook({
        progress: 100,
        book: firstBook,
        createdAt: subDays(new Date(), 7),
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        progress: 100,
        book: secondBook,
        createdAt: new Date(),
      });

      const result = calculateWeeklyStats([firstReadingProgress, secondReadingProgress]);

      expect(result.pagesLastWeek).toEqual(firstBook.pageCount);
      expect(result.pagesThisWeek).toEqual(secondBook.pageCount);
    });

    it("uses previous week's baseline for books continued into current week", () => {
      const fakeBook = createFakeBook({ pageCount: 200 });

      const lastWeekReadingProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 50,
        createdAt: subDays(new Date(), 7),
      });
      const newReadingProgress = createFakeReadingProgressWithBook({
        book: fakeBook,
        progress: 100,
        createdAt: new Date(),
      });

      const result = calculateWeeklyStats([lastWeekReadingProgress, newReadingProgress]);

      expect(result.pagesThisWeek).toEqual(
        ((newReadingProgress.progress - lastWeekReadingProgress.progress) / 100) * (fakeBook.pageCount ?? 0),
      );
    });

    it("handles books with zero page count (filter them out)", () => {
      const noPagesBook = createFakeBook({ id: 1, pageCount: 0, progress: 0 });
      const pagesBook = createFakeBook({ id: 2, pageCount: 200, progress: 0 });

      const noPagesProgress = createFakeReadingProgressWithBook({
        book: noPagesBook,
        progress: 100,
      });
      const pageProgress = createFakeReadingProgressWithBook({
        book: pagesBook,
        progress: 100,
      });

      const result = calculateWeeklyStats([noPagesProgress, pageProgress]);

      expect(result.pagesThisWeek).toEqual(pagesBook.pageCount);
    });

    it("assigns Sunday reading to previous week (weekStartsOn: Monday)", () => {
      const sundayBook = createFakeBook({ id: 1, pageCount: 100, progress: 0 });
      const mondayBook = createFakeBook({ id: 2, pageCount: 200, progress: 0 });

      const sundayProgress = createFakeReadingProgressWithBook({
        book: sundayBook,
        progress: 100,
        createdAt: new Date("2026-01-11T12:00:00"), // Sunday
      });
      const mondayProgress = createFakeReadingProgressWithBook({
        book: mondayBook,
        progress: 100,
        createdAt: new Date("2026-01-12T12:00:00"), // Monday (start of current week)
      });

      const result = calculateWeeklyStats([sundayProgress, mondayProgress]);

      expect(result.pagesLastWeek).toEqual(sundayBook.pageCount);
      expect(result.pagesThisWeek).toEqual(mondayBook.pageCount);
    });

    it("credits pages read again after a Restart in an earlier week from zero", () => {
      expect(calculateWeeklyStats(readRestartedAndReadAgain(), "UTC").pagesThisWeek).toBe(10);
    });

    it("credits pages read again after a Restart in the same week from zero", () => {
      const progress = restartedBookProgress([
        ["2026-01-05T12:00:00Z", 60],
        ["2026-01-12T12:00:00Z", 0, "RESTART"],
        ["2026-01-13T12:00:00Z", 10],
      ]);

      expect(calculateWeeklyStats(progress, "UTC").pagesThisWeek).toBe(10);
    });
  });
  describe("calculateYearlyStats", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
      vi.clearAllMocks();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns empty booksFinishedByYear array when given empty books array", () => {
      const result = calculateYearlyStats([], READING_GOAL_DEFAULT_THRESHOLD);

      expect(result.booksFinishedByYear.length).toEqual(0);
    });

    it("returns empty booksFinishedByYear array when no books have finishedAt", () => {
      const fakeBook = createFakeBook({ status: "READ", finishedAt: null });

      const result = calculateYearlyStats([fakeBook], READING_GOAL_DEFAULT_THRESHOLD);

      expect(result.booksFinishedByYear.length).toEqual(0);
    });

    it("counts books finished per year", () => {
      const lastYearBook = createFakeBook({ status: "READ", finishedAt: subYears(new Date(), 1) });
      const thisYearBook = createFakeBook({ status: "READ", finishedAt: new Date() });

      const result = calculateYearlyStats([lastYearBook, thisYearBook], READING_GOAL_DEFAULT_THRESHOLD);

      expect(result.booksFinishedByYear.find((entry) => entry.year === new Date().getFullYear())?.count).toEqual(1);
      expect(
        result.booksFinishedByYear.find((entry) => entry.year === subYears(new Date(), 1).getFullYear())?.count,
      ).toEqual(1);
    });

    it("handles multiple books finished in the same year", () => {
      const firstBook = createFakeBook({ status: "READ", id: 1, finishedAt: new Date() });
      const secondBook = createFakeBook({ status: "READ", id: 2, finishedAt: new Date() });

      const result = calculateYearlyStats([firstBook, secondBook], READING_GOAL_DEFAULT_THRESHOLD);

      expect(result.booksFinishedByYear.length).toEqual(1);
      expect(result.booksFinishedByYear[0].count).toEqual(2);
    });

    it("sorts by year descending", () => {
      const lastYearBook = createFakeBook({ status: "READ", finishedAt: subYears(new Date(), 1) });
      const thisYearBook = createFakeBook({ status: "READ", finishedAt: new Date() });

      const result = calculateYearlyStats([lastYearBook, thisYearBook], READING_GOAL_DEFAULT_THRESHOLD);

      expect(result.booksFinishedByYear[0].year).toBeGreaterThan(result.booksFinishedByYear[1].year);
    });

    it("filters out books below the threshold", () => {
      const fakeBook = createFakeBook({
        status: "READ",
        pageCount: READING_GOAL_DEFAULT_THRESHOLD - 1,
        finishedAt: new Date(),
      });

      const result = calculateYearlyStats([fakeBook], READING_GOAL_DEFAULT_THRESHOLD);

      expect(result.booksFinishedByYear.length).toEqual(0);
    });

    it("includes books at exactly the threshold", () => {
      const fakeBook = createFakeBook({
        status: "READ",
        pageCount: READING_GOAL_DEFAULT_THRESHOLD,
        finishedAt: new Date(),
      });

      const result = calculateYearlyStats([fakeBook], READING_GOAL_DEFAULT_THRESHOLD);

      expect(result.booksFinishedByYear.length).toEqual(1);
    });

    it("counts all books when threshold is 0", () => {
      const fakeBook = createFakeBook({ status: "READ", finishedAt: new Date() });

      const result = calculateYearlyStats([fakeBook], 0);

      expect(result.booksFinishedByYear.length).toEqual(1);
      expect(result.booksFinishedByYear[0].count).toEqual(1);
    });

    it("assigns books to local year, not UTC year, when timezone is provided", () => {
      // A book finished at 11 PM UTC-5 on Dec 31 is Jan 1 UTC — wrong year in UTC
      // finishedAt = 2025-01-01T03:00:00Z = Dec 31 2024 at 10 PM EST
      const fakeBook = createFakeBook({ status: "READ", finishedAt: new Date("2025-01-01T03:00:00Z"), pageCount: 300 });

      const result = calculateYearlyStats([fakeBook], READING_GOAL_DEFAULT_THRESHOLD, "America/New_York");

      // In America/New_York the book was finished on Dec 31 2024, not Jan 1 2025
      expect(result.booksFinishedByYear).toEqual([{ year: 2024, count: 1 }]);
    });

    it("does not count a book without a finishedAt", () => {
      const book = createFakeBook({
        status: "READ",
        finishedAt: null,
        pageCount: 300,
      });

      const result = calculateYearlyStats([book], 0, "UTC");
      expect(result.booksFinishedByYear).toEqual([]);
    });

    it("excludes a DNF book that still has a finishedAt", () => {
      const dnfBook = createFakeBook({ status: "DNF", finishedAt: new Date() });

      const result = calculateYearlyStats([dnfBook], READING_GOAL_DEFAULT_THRESHOLD);

      expect(result).toEqual({ booksFinishedByYear: [] });
    });

    it("excludes a READING book that still has a finishedAt", () => {
      const readingBook = createFakeBook({ status: "READING", finishedAt: new Date() });

      const result = calculateYearlyStats([readingBook], READING_GOAL_DEFAULT_THRESHOLD);

      expect(result).toEqual({ booksFinishedByYear: [] });
    });
  });
  describe("calculateOverallStats", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
      vi.clearAllMocks();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns zero stats when given empty array", () => {
      const result = calculateOverallStats([]);

      expect(result).toEqual({
        activeDays: 0,
        averagePagesPerWeek: 0,
        totalPagesRead: 0,
        weeksActive: 0,
      } satisfies OverallStats);
    });

    const readingThenAbandonmentTenDaysLater = (): ReturnType<typeof createFakeReadingProgressWithBook>[] => {
      const fakeBook = createFakeBook({ pageCount: 100 });
      return [
        createFakeReadingProgressWithBook({ book: fakeBook, progress: 30, createdAt: subDays(new Date(), 10) }),
        createFakeReadingProgressWithBook({ book: fakeBook, progress: 30, kind: "ABANDONMENT", createdAt: new Date() }),
      ];
    };

    it("does not count a day with only an Abandonment entry as an active day", () => {
      expect(calculateOverallStats(readingThenAbandonmentTenDaysLater()).activeDays).toBe(1);
    });

    it("does not count a week with only an Abandonment entry as an active week", () => {
      expect(calculateOverallStats(readingThenAbandonmentTenDaysLater()).weeksActive).toBe(1);
    });

    it("counts pages read again after a Restart toward the total pages read", () => {
      expect(calculateOverallStats(readRestartedAndReadAgain(), "UTC").totalPagesRead).toBe(70);
    });

    it("does not count the day of a Restart as an active day", () => {
      expect(calculateOverallStats(readRestartedAndReadAgain(), "UTC").activeDays).toBe(2);
    });

    it("totals the same pages read as the Reading Calendar for a restarted book", () => {
      const progress = readRestartedAndReadAgain();
      const calendarTotal = sumPagesRead(
        buildReadingCalendarDays({ year: 2026, timezone: "UTC", books: [restartedBook], progress }),
      );

      expect(calculateOverallStats(progress, "UTC").totalPagesRead).toBe(calendarTotal);
    });

    it("calculates total pages read across all books", () => {
      const firstBook = createFakeBook({ id: 1, progress: 0, pageCount: 100 });
      const secondBook = createFakeBook({ id: 2, progress: 0, pageCount: 200 });

      const newProgress = 50;
      const firstReadingProgress = createFakeReadingProgressWithBook({
        book: firstBook,
        progress: newProgress,
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        book: secondBook,
        progress: newProgress,
      });

      const totalPagesRead =
        (newProgress / 100) * (firstBook.pageCount ?? 0) + (newProgress / 100) * (secondBook.pageCount ?? 0);

      const result = calculateOverallStats([firstReadingProgress, secondReadingProgress]);
      expect(result.totalPagesRead).toEqual(totalPagesRead);
    });

    it("counts each day with reading activity once", () => {
      const firstReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 1),
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        createdAt: new Date(),
      });
      const thirdReadingProgress = createFakeReadingProgressWithBook({
        createdAt: new Date(),
      });

      const result = calculateOverallStats([firstReadingProgress, secondReadingProgress, thirdReadingProgress]);

      expect(result.activeDays).toEqual(2);
    });

    it("counts each week with reading activity once", () => {
      const firstBook = createFakeBook({ id: 1, pageCount: 100, progress: 0 });
      const secondBook = createFakeBook({ id: 2, pageCount: 200, progress: 0 });

      const firstReadingProgress = createFakeReadingProgressWithBook({
        progress: 100,
        book: firstBook,
        createdAt: subDays(new Date(), 7),
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        progress: 100,
        book: secondBook,
        createdAt: new Date(),
      });

      const result = calculateOverallStats([firstReadingProgress, secondReadingProgress]);

      expect(result.weeksActive).toEqual(2);
    });

    it("calculates average pages per active week", () => {
      const firstBook = createFakeBook({ id: 1, pageCount: 200, progress: 0 });
      const secondBook = createFakeBook({ id: 2, pageCount: 100, progress: 0 });

      const firstReadingProgress = createFakeReadingProgressWithBook({
        createdAt: subDays(new Date(), 7),
        book: firstBook,
        progress: 50,
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        createdAt: new Date(),
        book: secondBook,
        progress: 50,
      });

      const result = calculateOverallStats([firstReadingProgress, secondReadingProgress]);

      expect(result.averagePagesPerWeek).toEqual(75);
    });

    it("handles books with zero page count", () => {
      const noPagesBook = createFakeBook({ id: 1, pageCount: 0, progress: 0 });
      const pagesBook = createFakeBook({ id: 2, pageCount: 200, progress: 0 });

      const noPagesProgress = createFakeReadingProgressWithBook({
        book: noPagesBook,
        progress: 100,
      });
      const pageProgress = createFakeReadingProgressWithBook({
        book: pagesBook,
        progress: 100,
      });

      const result = calculateOverallStats([noPagesProgress, pageProgress]);

      expect(result.totalPagesRead).toEqual(pagesBook.pageCount);
    });
  });
  describe("calculateReadingStats", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
      vi.clearAllMocks();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns combined stats from all calculation functions", () => {
      const result = calculateReadingStats([], 0, "UTC", mockDate);

      expect(result).toMatchObject({
        daily: {
          pagesToday: expect.any(Number),
          averagePagesPerDay: expect.any(Number),
          pagesYesterday: expect.any(Number),
        } satisfies DailyStats,
        weekly: {
          pagesLastWeek: expect.any(Number),
          pagesThisWeek: expect.any(Number),
        } satisfies WeeklyStats,
        overall: {
          activeDays: expect.any(Number),
          averagePagesPerWeek: expect.any(Number),
          totalPagesRead: expect.any(Number),
          weeksActive: expect.any(Number),
        } satisfies OverallStats,
        streak: {
          currentStreak: expect.any(Number),
          isActiveToday: expect.any(Boolean),
          longestStreak: expect.any(Number),
          streakStart: expect.toSatisfy((val) => val === null || val instanceof Date),
        } satisfies StreakDetails,
      } satisfies ReadingStats);
    });
  });
  describe("transformProgressHistory", () => {
    it("handles empty history (return empty array)", () => {
      const result = transformProgressHistory([]);

      expect(result).toEqual([]);
    });

    it("adds progressSinceLast field to each entry", () => {
      const entry = createFakeReadingProgress({ progress: 25 });

      const result = transformProgressHistory([entry]);

      expect(result[0]).toHaveProperty("progressSinceLast");
    });

    it("calculates first entry's progressSinceLast as its own progress", () => {
      const entry = createFakeReadingProgress({ progress: 25 });

      const result = transformProgressHistory([entry]);

      expect(result[0].progressSinceLast).toEqual(25);
    });

    it("calculates progressSinceLast for later entries as current - previous", () => {
      const firstEntry = createFakeReadingProgress({ id: "1", progress: 25 });
      const secondEntry = createFakeReadingProgress({ id: "2", progress: 50 });
      const thirdEntry = createFakeReadingProgress({ id: "3", progress: 75 });

      const result = transformProgressHistory([firstEntry, secondEntry, thirdEntry]);

      expect(result[0].progressSinceLast).toEqual(25);
      expect(result[1].progressSinceLast).toEqual(25);
      expect(result[2].progressSinceLast).toEqual(25);
    });
  });

  describe("calculatePagesForBook", () => {
    const book = (overrides: { finishedAt?: Date | null } = {}): { pageCount: number; finishedAt: Date | null } => ({
      pageCount: 300,
      finishedAt: null as Date | null,
      ...overrides,
    });

    it("credits an unfinished book pages in proportion to its logged progress", () => {
      const entries = [{ progress: 40, createdAt: new Date("2026-01-01") }];
      expect(calculatePagesForBook(entries as never, book())).toBe(120); // 40% of 300
    });

    it("credits the full page count for a finished book", () => {
      expect(calculatePagesForBook([], book({ finishedAt: new Date("2026-01-01") }))).toBe(300);
    });

    it("credits an unfinished book its highest logged progress when a later entry is lower", () => {
      const entries = [
        { progress: 100, createdAt: new Date("2026-06-01") },
        { progress: 20, createdAt: new Date("2026-07-15") },
      ];
      const result = calculatePagesForBook(entries as never, book({ finishedAt: null }));
      expect(result).toBe(300);
    });

    it("credits the full page count for a finished book whose logged progress never reached 100%", () => {
      // Pins the reviewed, intentional divergence from the old max-progress
      // formula: a finished book is credited its full pageCount the moment
      // finishedAt is set, NOT the max logged progress (95% here) — CWA sync
      // doesn't force progress to 100 when marking a book read, so this is a
      // real, live case. See design spec's Progress-history invariant
      // section for the reviewed decision to keep this behavior.
      const entries = [{ progress: 95, createdAt: new Date("2026-01-01") }];
      expect(calculatePagesForBook(entries as never, book({ finishedAt: new Date("2026-01-02") }))).toBe(300); // full pageCount, not 95% of it (285)
    });
  });
});

describe("getYearPositionInTimezone", () => {
  it("counts New Year's Day as the year's first day", () => {
    expect(getYearPositionInTimezone(new Date("2026-01-01T12:00:00Z"), "UTC")).toEqual({
      year: 2026,
      dayOfYear: 1,
      daysInYear: 365,
    });
  });

  it("reports the reader's new year while UTC is still in the old one", () => {
    // 06:00 on 1 January 2027 in Auckland
    const result = getYearPositionInTimezone(new Date("2026-12-31T17:00:00Z"), "Pacific/Auckland");

    expect(result).toEqual({ year: 2027, dayOfYear: 1, daysInYear: 365 });
  });

  it("reports the reader's old year while UTC is already in the new one", () => {
    // 19:00 on 31 December 2026 in New York
    const result = getYearPositionInTimezone(new Date("2027-01-01T00:00:00Z"), "America/New_York");

    expect(result).toEqual({ year: 2026, dayOfYear: 365, daysInYear: 365 });
  });

  it("counts the extra day of a leap year", () => {
    const result = getYearPositionInTimezone(new Date("2028-12-31T12:00:00Z"), "UTC");

    expect(result).toEqual({ year: 2028, dayOfYear: 366, daysInYear: 366 });
  });
});
