import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeBook, createFakeReadingGoal, createMockCaller } from "@/lib/test-utils";
import type { BookWithSeries } from "@/lib/types/book";
import { yearInReviewRouter } from "@/trpc/routers/year-in-review";

const finishedBooksIn = (year: number, count: number): (BookWithSeries & { authors: [] })[] =>
  Array.from({ length: count }, (_, index) => ({
    ...createFakeBook({
      id: index + 1,
      status: "READ",
      pageCount: 300,
      finishedAt: new Date(`${year}-06-15T12:00:00Z`),
    }),
    // The review loader selects each book's BookAuthor links
    authors: [],
  }));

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
    it("returns the review of the requested year", async () => {
      const { caller, mockDb } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);

      const review = await caller.getReview(2025);

      expect(review.year).toBe(2025);
    });

    it("reports the year's Finished Book count", async () => {
      const { caller, mockDb } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);

      const review = await caller.getReview(2025);

      expect(review.stats.booksFinished.count).toBe(6);
    });

    it("marks a past year's review as complete", async () => {
      const { caller, mockDb } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);

      const review = await caller.getReview(2025);

      expect(review.isInProgress).toBe(false);
    });

    it("marks the current year's review as in progress", async () => {
      const { caller, mockDb } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2026, 6));
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);

      const review = await caller.getReview(2026);

      expect(review.isInProgress).toBe(true);
    });

    it("includes the goal result when the year has a goal", async () => {
      const { caller, mockDb } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingGoal.findUnique).mockResolvedValue(createFakeReadingGoal({ year: 2025, goal: 10 }));

      const review = await caller.getReview(2025);

      expect(review.stats.booksFinished.goal).toEqual({ target: 10, met: false });
    });

    it("leaves the goal result out when the year has no goal", async () => {
      const { caller, mockDb } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingGoal.findUnique).mockResolvedValue(null);

      const review = await caller.getReview(2025);

      expect(review.stats.booksFinished).not.toHaveProperty("goal");
    });

    it("reads only the signed-in user's books", async () => {
      const { caller, mockDb, mockUser } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);

      await caller.getReview(2025);

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: mockUser.id }) }),
      );
    });

    it("rejects an ineligible year as not found", async () => {
      const { caller, mockDb } = createMockCaller(yearInReviewRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 4));

      await expect(caller.getReview(2025)).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("rejects a year that is not a whole number", async () => {
      const { caller } = createMockCaller(yearInReviewRouter);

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
