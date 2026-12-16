import { describe, expect, it } from "vitest";

import { createFakeReadingProgressWithBook } from "@/lib/test-utils";
import type { ReadingProgressWithBook } from "@/lib/types/reading";

import { buildLongestStreakStat } from "./longest-streak";
import { makeFinishedBooks, makeReviewInput, makeReviewProgress } from "./test-fixtures";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS } from "./year-in-review";

const BOOK = { id: 1, pageCount: 100, title: "A Book", finishedAt: null, status: "READING" } as const;

/** A progress entry on a 100-page book, so each percentage point is one page. */
const progressAt = (createdAt: string, progress: number): ReadingProgressWithBook =>
  createFakeReadingProgressWithBook({ bookId: BOOK.id, book: BOOK, createdAt: new Date(createdAt), progress });

const makeInput = (
  progress: ReadingProgressWithBook[],
  { minimumPagesForStreak = 0, timezone = "UTC" }: { minimumPagesForStreak?: number; timezone?: string } = {},
): Parameters<typeof buildLongestStreakStat>[0] => ({
  year: 2025,
  progress,
  minimumPagesForStreak,
  settings: { timezone },
});

describe("buildLongestStreakStat", () => {
  const threeDayRunThenOneDay = (): ReadingProgressWithBook[] => [
    progressAt("2025-03-01T12:00:00Z", 10),
    progressAt("2025-03-02T12:00:00Z", 20),
    progressAt("2025-03-03T12:00:00Z", 30),
    progressAt("2025-03-10T12:00:00Z", 40),
  ];

  it("reports the length of the longest run of consecutive reading days", () => {
    expect(buildLongestStreakStat(makeInput(threeDayRunThenOneDay()))?.days).toBe(3);
  });

  it("reports the first and last dates of the longest run of consecutive reading days", () => {
    expect(buildLongestStreakStat(makeInput(threeDayRunThenOneDay()))).toMatchObject({
      start: "2025-03-01",
      end: "2025-03-03",
    });
  });

  it("counts only the days inside the year of a streak that spans New Year", () => {
    const progress = [
      progressAt("2024-12-29T12:00:00Z", 10),
      progressAt("2024-12-30T12:00:00Z", 20),
      progressAt("2024-12-31T12:00:00Z", 30),
      progressAt("2025-01-01T12:00:00Z", 40),
      progressAt("2025-01-02T12:00:00Z", 50),
    ];

    expect(buildLongestStreakStat(makeInput(progress))).toEqual({ days: 2, start: "2025-01-01", end: "2025-01-02" });
  });

  it("breaks a streak on a day with fewer pages than the minimum for a streak", () => {
    const progress = [
      progressAt("2025-03-01T12:00:00Z", 10),
      progressAt("2025-03-02T12:00:00Z", 12),
      progressAt("2025-03-03T12:00:00Z", 22),
      progressAt("2025-03-04T12:00:00Z", 32),
    ];

    const stat = buildLongestStreakStat(makeInput(progress, { minimumPagesForStreak: 10 }));

    expect(stat).toEqual({ days: 2, start: "2025-03-03", end: "2025-03-04" });
  });

  it("measures the year's first reading day against progress logged the year before", () => {
    const progress = [progressAt("2024-12-31T12:00:00Z", 30), progressAt("2025-01-01T12:00:00Z", 35)];

    expect(buildLongestStreakStat(makeInput(progress, { minimumPagesForStreak: 10 }))).toBeUndefined();
  });

  it("buckets reading days in the reader's timezone", () => {
    // 23:30 UTC on 3 March is already 4 March in Stockholm, breaking what would be a three-day streak in UTC.
    const progress = [
      progressAt("2025-03-01T12:00:00Z", 10),
      progressAt("2025-03-02T12:00:00Z", 20),
      progressAt("2025-03-03T23:30:00Z", 30),
    ];

    const stat = buildLongestStreakStat(makeInput(progress, { timezone: "Europe/Stockholm" }));

    expect(stat).toEqual({ days: 2, start: "2025-03-01", end: "2025-03-02" });
  });

  it("leaves the stat out when the year has no qualifying reading day", () => {
    const progress = [progressAt("2024-06-01T12:00:00Z", 10)];

    expect(buildLongestStreakStat(makeInput(progress))).toBeUndefined();
  });
});

describe("buildYearInReview", () => {
  it("reports the year's longest reading streak", () => {
    const book = { id: 1, pageCount: 100, title: "A Book", finishedAt: null, status: "READING" } as const;
    const progress = ["2025-03-01T12:00:00Z", "2025-03-02T12:00:00Z"].map((createdAt, index) =>
      makeReviewProgress({ book, createdAt: new Date(createdAt), progress: (index + 1) * 10 }),
    );

    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS), progress }));

    expect(result).toMatchObject({
      review: { stats: { longestStreak: { days: 2, start: "2025-03-01", end: "2025-03-02" } } },
    });
  });

  it("leaves the longest streak out when the year has no qualifying reading day", () => {
    const result = buildYearInReview(
      makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS), progress: [] }),
    );

    if (!result.eligible) throw new Error("expected an eligible year");
    expect(result.review.stats).not.toHaveProperty("longestStreak");
  });
});
