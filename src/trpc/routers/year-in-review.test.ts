import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { notPrivateBookWhere } from "@/lib/book/privacy";
import { createFakeBook, createFakeReadingGoal, createMockCaller } from "@/lib/test-utils";
import type { BookWithSeries } from "@/lib/types/book";
import { reviewPrivacySelect } from "@/lib/year-in-review/year-in-review";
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

/** A mock caller whose user has no reading progress unless a test sets some. */
const createReviewCaller = (): ReturnType<typeof createMockCaller<typeof yearInReviewRouter>> => {
  const mock = createMockCaller(yearInReviewRouter);
  vi.mocked(mock.mockDb.readingProgress.findMany).mockResolvedValue([]);
  return mock;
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
    it("returns the review of the requested year", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));

      const review = await caller.getReview(2025);

      expect(review.year).toBe(2025);
    });

    it("reports the year's Finished Book count", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));

      const review = await caller.getReview(2025);

      expect(review.stats.booksFinished.count).toBe(6);
    });

    it("marks a past year's review as complete", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));

      const review = await caller.getReview(2025);

      expect(review.isInProgress).toBe(false);
    });

    it("marks the current year's review as in progress", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2026, 6));

      const review = await caller.getReview(2026);

      expect(review.isInProgress).toBe(true);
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

    it("loads each book's privacy mode and Genre private flags", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));

      await caller.getReview(2025);

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ select: expect.objectContaining(reviewPrivacySelect) }),
      );
    });

    it("loads the privacy mode and Genre private flags of each progress entry's book", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue(finishedBooksIn(2025, 6));

      await caller.getReview(2025);

      expect(mockDb.readingProgress.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: { book: { select: expect.objectContaining(reviewPrivacySelect) } },
        }),
      );
    });

    it("leaves a Private Book out of the Finished Book count", async () => {
      const { caller, mockDb } = createReviewCaller();
      const [privateBook, ...books] = finishedBooksIn(2025, 7);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([{ ...privateBook, privacyMode: "PRIVATE" }, ...books]);

      const review = await caller.getReview(2025);

      expect(review.stats.booksFinished.count).toBe(6);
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
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue([...finishedBooksIn(2024, 4), ...finishedBooksIn(2025, 5)]);

      const { years } = await caller.getEligibleYears();

      expect(years).toEqual([2025]);
    });

    it("reads only the signed-in user's books", async () => {
      const { caller, mockDb, mockUser } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      await caller.getEligibleYears();

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: mockUser.id }) }),
      );
    });

    it("leaves Private Books out of the books it counts", async () => {
      const { caller, mockDb } = createReviewCaller();
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      await caller.getEligibleYears();

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ AND: expect.arrayContaining([notPrivateBookWhere]) }),
        }),
      );
    });

    it("does not count a Private Book toward a year", async () => {
      const { caller, mockDb } = createReviewCaller();
      const [privateBook, ...books] = finishedBooksIn(2025, 5);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([{ ...privateBook, privacyMode: "PRIVATE" }, ...books]);

      const { years } = await caller.getEligibleYears();

      expect(years).toEqual([]);
    });

    it("reports the current year in the user's timezone", async () => {
      vi.setSystemTime(new Date("2026-01-01T02:00:00Z"));
      const { caller, mockDb, mockUser } = createReviewCaller();
      mockUser.timezone = "America/New_York";
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      const { currentYear } = await caller.getEligibleYears();

      expect(currentYear).toBe(2025);
    });
  });
});
