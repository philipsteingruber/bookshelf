import { describe, expect, it } from "vitest";

import { createFakeBook, createFakeReadingProgressWithBook } from "@/lib/test-utils";

import { computeAutomationStreak } from "./streak";

const NOW = new Date("2026-03-10T12:00:00Z");

const user = { minimumPagesForStreak: 0, timezone: "UTC" };

const progressOn = (
  createdAt: string,
  progress: number,
  book = createFakeBook({ id: 1, pageCount: 200 }),
): ReturnType<typeof createFakeReadingProgressWithBook> =>
  createFakeReadingProgressWithBook({ bookId: book.id, book, createdAt: new Date(createdAt), progress });

describe("computeAutomationStreak", () => {
  it("counts reading today as a current streak of one day", () => {
    const streak = computeAutomationStreak([progressOn("2026-03-10T08:00:00Z", 10)], user, NOW);

    expect(streak.current).toBe(1);
  });

  it("judges the current streak against the time it is given rather than the wall clock", () => {
    const streak = computeAutomationStreak(
      [progressOn("2026-03-10T08:00:00Z", 10)],
      user,
      new Date("2026-03-11T12:00:00Z"),
    );

    expect(streak.current).toBe(1);
  });

  it("reports the longest run of consecutive reading days even after it has ended", () => {
    const progress = [
      progressOn("2026-03-01T08:00:00Z", 10),
      progressOn("2026-03-02T08:00:00Z", 20),
      progressOn("2026-03-03T08:00:00Z", 30),
      progressOn("2026-03-10T08:00:00Z", 40),
    ];

    const streak = computeAutomationStreak(progress, user, NOW);

    expect(streak.longest).toBe(3);
  });

  it("leaves out a day on which fewer pages than the user's minimum were read", () => {
    // 5% of 200 pages = 10 pages, below the 15-page minimum.
    const streak = computeAutomationStreak(
      [progressOn("2026-03-10T08:00:00Z", 5)],
      { ...user, minimumPagesForStreak: 15 },
      NOW,
    );

    expect(streak.current).toBe(0);
  });

  it("assigns reading to the calendar day in the user's time zone", () => {
    // 23:30 UTC on 8 Mar is already 9 Mar (yesterday) in Stockholm, so the streak is still alive.
    const streak = computeAutomationStreak(
      [progressOn("2026-03-08T23:30:00Z", 10)],
      { ...user, timezone: "Europe/Stockholm" },
      NOW,
    );

    expect(streak.current).toBe(1);
  });

  it("reports no current streak when the last reading day was before yesterday", () => {
    const streak = computeAutomationStreak([progressOn("2026-03-08T08:00:00Z", 10)], user, NOW);

    expect(streak.current).toBe(0);
  });

  it("reports the time of the latest progress entry as the last reading date", () => {
    const progress = [progressOn("2026-03-08T08:00:00Z", 10), progressOn("2026-03-09T21:15:00Z", 20)];

    const streak = computeAutomationStreak(progress, user, NOW);

    expect(streak.lastReadingDate).toBe("2026-03-09T21:15:00.000Z");
  });

  it("leaves an Abandonment entry out of the last reading date", () => {
    const progress = [
      progressOn("2026-03-08T08:00:00Z", 10),
      { ...progressOn("2026-03-09T21:15:00Z", 10), kind: "ABANDONMENT" as const },
    ];

    const streak = computeAutomationStreak(progress, user, NOW);

    expect(streak.lastReadingDate).toBe("2026-03-08T08:00:00.000Z");
  });

  it("reports no last reading date when there is no progress", () => {
    const streak = computeAutomationStreak([], user, NOW);

    expect(streak.lastReadingDate).toBeNull();
  });
});
