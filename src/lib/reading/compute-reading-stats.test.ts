import { describe, expect, it } from "vitest";

import {
  createFakeProgressOnHundredPageBook as progressOnHundredPageBook,
  createFakeReadingProgressWithBook,
} from "@/lib/test-utils";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

import { computeReadingStats } from "./compute-reading-stats";

const UTC = { minimumPagesForStreak: 0, timezone: "UTC" };
const NOW = new Date("2026-03-10T12:00:00Z");

/** Three consecutive reading days ending on the given day of March 2026. */
const threeDayRunEndingOn = (lastDay: number): ReadingProgressWithBook[] => [
  progressOnHundredPageBook(`2026-03-${String(lastDay - 2).padStart(2, "0")}T12:00:00Z`, 10),
  progressOnHundredPageBook(`2026-03-${String(lastDay - 1).padStart(2, "0")}T12:00:00Z`, 20),
  progressOnHundredPageBook(`2026-03-${String(lastDay).padStart(2, "0")}T12:00:00Z`, 30),
];

describe("computeReadingStats", () => {
  it("keeps the current streak alive while its last day is yesterday", () => {
    expect(computeReadingStats(threeDayRunEndingOn(9), UTC, NOW).currentStreak).toBe(3);
  });

  it("keeps the current streak alive while its last day is today", () => {
    expect(computeReadingStats(threeDayRunEndingOn(10), UTC, NOW).currentStreak).toBe(3);
  });

  it("reports no current streak once a full day has passed without reading", () => {
    expect(computeReadingStats(threeDayRunEndingOn(8), UTC, NOW).currentStreak).toBe(0);
  });

  it("judges liveness against the time it is given rather than the wall clock", () => {
    const aWeekLater = new Date("2026-03-17T12:00:00Z");

    expect(computeReadingStats(threeDayRunEndingOn(10), UTC, aWeekLater).currentStreak).toBe(0);
  });

  it("ends the current streak at a day with fewer pages than the Streak Minimum", () => {
    const progress = [
      progressOnHundredPageBook("2026-03-07T12:00:00Z", 10),
      progressOnHundredPageBook("2026-03-08T12:00:00Z", 12),
      progressOnHundredPageBook("2026-03-09T12:00:00Z", 22),
      progressOnHundredPageBook("2026-03-10T12:00:00Z", 32),
    ];

    expect(computeReadingStats(progress, { ...UTC, minimumPagesForStreak: 10 }, NOW).currentStreak).toBe(2);
  });

  it("breaks the current streak when its only recent day falls below the Streak Minimum", () => {
    const progress = [
      progressOnHundredPageBook("2026-03-08T12:00:00Z", 30),
      progressOnHundredPageBook("2026-03-09T12:00:00Z", 35),
    ];

    expect(computeReadingStats(progress, { ...UTC, minimumPagesForStreak: 10 }, NOW).currentStreak).toBe(0);
  });

  it("draws day boundaries in the reader's timezone", () => {
    // 23:30 UTC on 8 March is already 9 March in Stockholm, so the run has a gap on 8 March there.
    const progress = [
      progressOnHundredPageBook("2026-03-07T12:00:00Z", 10),
      progressOnHundredPageBook("2026-03-08T23:30:00Z", 20),
      progressOnHundredPageBook("2026-03-10T08:00:00Z", 30),
    ];

    expect(computeReadingStats(progress, UTC, NOW).currentStreak).toBe(1);
    expect(computeReadingStats(progress, { ...UTC, timezone: "Europe/Stockholm" }, NOW).currentStreak).toBe(2);
  });

  it("decides what today is in the reader's timezone", () => {
    // At 23:30 UTC on 10 March it is already 11 March in Stockholm, so 9 March is no longer yesterday there.
    const lateEvening = new Date("2026-03-10T23:30:00Z");

    expect(
      computeReadingStats(threeDayRunEndingOn(9), { ...UTC, timezone: "Europe/Stockholm" }, lateEvening).currentStreak,
    ).toBe(0);
  });

  it("reports the longest run of qualifying days even after the current streak broke", () => {
    const progress = [
      progressOnHundredPageBook("2026-02-01T12:00:00Z", 10),
      progressOnHundredPageBook("2026-02-02T12:00:00Z", 20),
      progressOnHundredPageBook("2026-02-03T12:00:00Z", 30),
      progressOnHundredPageBook("2026-02-04T12:00:00Z", 40),
      progressOnHundredPageBook("2026-03-10T12:00:00Z", 50),
    ];

    expect(computeReadingStats(progress, UTC, NOW).longestStreak).toBe(4);
  });

  it("counts an unfinished book's pages up to its furthest progress toward total pages read", () => {
    const progress = [
      progressOnHundredPageBook("2026-03-01T12:00:00Z", 20),
      progressOnHundredPageBook("2026-03-02T12:00:00Z", 45),
    ];

    expect(computeReadingStats(progress, UTC, NOW).totalPagesRead).toBe(45);
  });

  it("counts a finished book at its full length toward total pages read", () => {
    const finishedBook = { id: 2, pageCount: 300, title: "Finished", finishedAt: new Date("2026-03-05T12:00:00Z") };
    const progress = [
      progressOnHundredPageBook("2026-03-01T12:00:00Z", 20),
      createFakeReadingProgressWithBook({
        bookId: finishedBook.id,
        book: finishedBook,
        createdAt: new Date("2026-03-05T12:00:00Z"),
        progress: 60,
      }),
    ];

    expect(computeReadingStats(progress, UTC, NOW).totalPagesRead).toBe(320);
  });

  it("counts every day with logged progress as an active day, whatever the Streak Minimum", () => {
    const progress = [
      progressOnHundredPageBook("2026-03-01T08:00:00Z", 1),
      progressOnHundredPageBook("2026-03-01T20:00:00Z", 2),
      progressOnHundredPageBook("2026-03-04T12:00:00Z", 3),
    ];

    expect(computeReadingStats(progress, { ...UTC, minimumPagesForStreak: 50 }, NOW).totalActiveDays).toBe(2);
  });

  it("reports activity today when any progress was logged today, even below the Streak Minimum", () => {
    const progress = [progressOnHundredPageBook("2026-03-10T08:00:00Z", 1)];

    expect(computeReadingStats(progress, { ...UTC, minimumPagesForStreak: 50 }, NOW).isActiveToday).toBe(true);
  });

  it("reports no activity today when the latest progress was logged yesterday", () => {
    expect(computeReadingStats(threeDayRunEndingOn(9), UTC, NOW).isActiveToday).toBe(false);
  });

  it("reports when the latest progress was logged", () => {
    expect(computeReadingStats(threeDayRunEndingOn(9), UTC, NOW).lastReadingDate).toEqual(
      new Date("2026-03-09T12:00:00Z"),
    );
  });

  it("reports zeroed stats for a reader with no counted progress", () => {
    expect(computeReadingStats([], UTC, NOW)).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      isActiveToday: false,
      lastReadingDate: null,
      totalPagesRead: 0,
      totalActiveDays: 0,
    });
  });
});
