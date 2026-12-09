import { describe, expect, it } from "vitest";

import { buildSummaryCard } from "./summary-card";
import type { RatedBook, YearInReview, YearInReviewStats } from "./year-in-review";

const makeReview = (overrides: Partial<YearInReview> = {}, stats: Partial<YearInReviewStats> = {}): YearInReview => ({
  year: 2025,
  isInProgress: false,
  ...overrides,
  stats: {
    booksFinished: { count: 12 },
    pagesRead: { total: 3400 },
    abandoned: { count: 0 },
    ...stats,
  },
});

describe("buildSummaryCard", () => {
  it("labels a finished year with the year alone", () => {
    const card = buildSummaryCard(makeReview({ year: 2025, isInProgress: false }));

    expect(card.yearLabel).toBe("2025");
  });

  it("labels the year still in progress as so far", () => {
    const card = buildSummaryCard(makeReview({ year: 2026, isInProgress: true }));

    expect(card.yearLabel).toBe("2026 so far");
  });

  it("names every tied top author when they fit on the card", () => {
    const card = buildSummaryCard(
      makeReview({}, { topAuthors: { authors: ["Ann Leckie", "Iain Banks"], bookCount: 3 } }),
    );

    expect(card.topAuthor).toBe("Ann Leckie, Iain Banks");
  });

  it("counts tied top authors beyond the named limit as more", () => {
    const card = buildSummaryCard(
      makeReview(
        {},
        { topAuthors: { authors: ["Ann Leckie", "Iain Banks", "Le Guin", "N. K. Jemisin"], bookCount: 3 } },
      ),
    );

    expect(card.topAuthor).toBe("Ann Leckie, Iain Banks +2 more");
  });

  it("reports a reached goal against its target", () => {
    const card = buildSummaryCard(makeReview({}, { booksFinished: { count: 12, goal: { target: 10, met: true } } }));

    expect(card.goalResult).toBe("Goal reached: 12 of 10");
  });

  it("reports an unmet goal for a finished year as missed", () => {
    const card = buildSummaryCard(
      makeReview({ isInProgress: false }, { booksFinished: { count: 8, goal: { target: 10, met: false } } }),
    );

    expect(card.goalResult).toBe("Goal missed: 8 of 10");
  });

  it("reports an unmet goal for the year still in progress as in progress", () => {
    const card = buildSummaryCard(
      makeReview({ isInProgress: true }, { booksFinished: { count: 8, goal: { target: 10, met: false } } }),
    );

    expect(card.goalResult).toBe("Goal in progress: 8 of 10");
  });

  it("shows the top-rated books as covers in ranked order", () => {
    const ratedBook = (id: number, coverUrl: string | null): RatedBook => ({
      id,
      title: `Book ${id}`,
      author: "Ann Leckie",
      coverUrl,
      rating: 5,
      finishedAt: new Date("2025-06-01T12:00:00Z"),
    });
    const topFive = [ratedBook(3, "https://covers.test/3.jpg"), ratedBook(1, null)];

    const card = buildSummaryCard(makeReview({}, { highestRated: { rating: 5, books: topFive, topFive } }));

    expect(card.covers).toEqual([
      { id: 3, title: "Book 3", coverUrl: "https://covers.test/3.jpg" },
      { id: 1, title: "Book 1", coverUrl: null },
    ]);
  });

  it("formats pages read with thousands separators", () => {
    const card = buildSummaryCard(makeReview({}, { pagesRead: { total: 12345 } }));

    expect(card.pagesRead).toBe("12,345");
  });

  it("shows the longest streak as a count of days", () => {
    const card = buildSummaryCard(
      makeReview({}, { longestStreak: { days: 14, start: "2025-03-01", end: "2025-03-14" } }),
    );

    expect(card.longestStreak).toBe("14 days");
  });

  it("uses the singular for a one-day longest streak", () => {
    const card = buildSummaryCard(
      makeReview({}, { longestStreak: { days: 1, start: "2025-03-01", end: "2025-03-01" } }),
    );

    expect(card.longestStreak).toBe("1 day");
  });

  it("leaves off every optional stat the review lacks", () => {
    const card = buildSummaryCard(
      makeReview({ year: 2025, isInProgress: false }, { booksFinished: { count: 5 }, pagesRead: { total: 1500 } }),
    );

    expect(card).toEqual({ yearLabel: "2025", booksFinished: "5", pagesRead: "1,500", covers: [] });
  });
});
