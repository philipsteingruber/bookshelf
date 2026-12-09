import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BookWithSeries } from "@/lib/types/book";
import type { ReadingProgressWithBook } from "@/lib/types/reading";
import {
  createFakeBook,
  createFakeReadingGoal,
  createFakeReadingProgressWithBook,
  createMockCaller,
} from "@/lib/test-utils";
import { yearInReviewRouter } from "@/trpc/routers/year-in-review";

const finishedBooksIn = (year: number, count: number): BookWithSeries[] =>
  Array.from({ length: count }, (_, index) =>
    createFakeBook({
      id: index + 1,
      status: "READ",
      pageCount: 300,
      finishedAt: new Date(`${year}-06-15T12:00:00Z`),
    }),
  );

/** A caller whose user has logged no reading progress unless a test says otherwise. */
const createReviewCaller = (): ReturnType<typeof createMockCaller<typeof yearInReviewRouter>> => {
  const mockCaller = createMockCaller(yearInReviewRouter);
  vi.mocked(mockCaller.mockDb.readingProgress.findMany).mockResolvedValue([]);
  return mockCaller;
};

describe("yearInReviewRouter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-01T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("getReview", () => {
    it("returns the review of an eligible year", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));

      const review = await caller.getReview(2025);

      expect(review).toMatchObject({ year: 2025, isInProgress: false, stats: { booksFinished: { count: 6 } } });
    });

    it("includes the goal result when the year has a goal", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));
      vi.mocked(mockDb.readingGoal.findUnique).mockResolvedValue(createFakeReadingGoal({ year: 2025, goal: 10 }));

      const review = await caller.getReview(2025);

      expect(review.stats.booksFinished.goal).toEqual({ target: 10, met: false });
    });

    it("leaves the goal result out when the year has no goal", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));
      vi.mocked(mockDb.readingGoal.findUnique).mockResolvedValue(null);

      const review = await caller.getReview(2025);

      expect(review.stats.booksFinished).not.toHaveProperty("goal");
    });

    it("reads only the signed-in user's books", async () => {
      const { caller, mockDb, mockUser } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));

      await caller.getReview(2025);

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: mockUser.id }) }),
      );
    });

    it("credits the user's logged progress to Pages Read", async () => {
      const { caller, mockDb, mockUser } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        ...finishedBooksIn(2025, 5),
        createFakeBook({ id: 99, status: "READING", pageCount: 100, finishedAt: null }),
      ]);
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([
        createFakeReadingProgressWithBook({
          book: { id: 99, pageCount: 100, title: "Book" },
          userId: mockUser.id,
          bookId: 99,
          progress: 50,
          createdAt: new Date("2025-08-01T12:00:00Z"),
        }),
      ]);

      const review = await caller.getReview(2025);

      expect(review.stats.pagesRead).toEqual({ total: 1550 });
    });

    it("reads only the signed-in user's reading progress", async () => {
      const { caller, mockDb, mockUser } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));

      await caller.getReview(2025);

      expect(mockDb.readingProgress.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: mockUser.id }) }),
      );
    });

    it("computes the longest streak from the user's progress and minimum pages for a streak", async () => {
      const { caller, mockDb, mockUser } = createReviewCaller();
      mockUser.minimumPagesForStreak = 10;
      const book = { id: 1, pageCount: 100, title: "Streak Book" };
      const progressOn = (day: string, progress: number): ReadingProgressWithBook =>
        createFakeReadingProgressWithBook({ bookId: 1, progress, createdAt: new Date(`${day}T12:00:00Z`), book });
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([
        progressOn("2025-03-01", 20),
        progressOn("2025-03-02", 25),
        progressOn("2025-03-03", 45),
      ]);

      const review = await caller.getReview(2025);

      expect(review.stats.longestStreak).toMatchObject({ days: 1 });
    });

    it("rejects an ineligible year as not found", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 4));

      await expect(caller.getReview(2025)).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("rejects a year that is not a whole number", async () => {
      const { caller } = createReviewCaller();

      await expect(caller.getReview(2025.5)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
  });

  describe("getEligibleYears", () => {
    it("lists only the years that have a review", async () => {
      const { caller, mockDb } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([...finishedBooksIn(2024, 4), ...finishedBooksIn(2025, 5)]);

      const { years } = await caller.getEligibleYears();

      expect(years).toEqual([2025]);
    });

    it("orders the years most recent first", async () => {
      const { caller, mockDb } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([...finishedBooksIn(2023, 5), ...finishedBooksIn(2025, 5)]);

      const { years } = await caller.getEligibleYears();

      expect(years).toEqual([2025, 2023]);
    });

    it("reads only the signed-in user's books", async () => {
      const { caller, mockDb, mockUser } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      await caller.getEligibleYears();

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: mockUser.id }) }),
      );
    });

    it("reports the current year in the user's timezone", async () => {
      vi.setSystemTime(new Date("2026-01-01T02:00:00Z"));
      const { caller, mockDb, mockUser } = createMockCaller(yearInReviewRouter);
      mockUser.timezone = "America/New_York";
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      const { currentYear } = await caller.getEligibleYears();

      expect(currentYear).toBe(2025);
    });
  });
});
