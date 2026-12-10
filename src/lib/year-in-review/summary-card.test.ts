import { describe, expect, it } from "vitest";

import type { RatedBook } from "./highest-rated";
import { buildSummaryCard } from "./summary-card";
import { SUMMARY_CARD_FORMAT_SPECS } from "./summary-card-format";
import type { YearInReviewStats } from "./stats";
import type { YearInReview } from "./year-in-review";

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

const ratedBook = (id: number, rating: number): RatedBook => ({
  id,
  title: `Book ${id}`,
  author: "Le Guin",
  coverUrl: `https://covers.example/${id}.jpg`,
  rating,
  finishedAt: new Date("2025-06-01T12:00:00Z"),
});

describe("buildSummaryCard", () => {
  it("labels a finished year with the year alone", () => {
    const card = buildSummaryCard(makeReview({ year: 2025, isInProgress: false }), "square");

    expect(card.yearLabel).toBe("2025");
  });

  it("labels the year still in progress as so far", () => {
    const card = buildSummaryCard(makeReview({ year: 2026, isInProgress: true }), "square");

    expect(card.yearLabel).toBe("2026 so far");
  });

  it("names every tied top author when they fit on the card", () => {
    const card = buildSummaryCard(
      makeReview({}, { topAuthors: { authors: ["Ann Leckie", "Iain Banks"], bookCount: 3 } }),
      "square",
    );

    expect(card.topAuthor).toBe("Ann Leckie, Iain Banks");
  });

  it("counts tied top authors beyond the two named as more", () => {
    const card = buildSummaryCard(
      makeReview(
        {},
        { topAuthors: { authors: ["Ann Leckie", "Iain Banks", "Le Guin", "N. K. Jemisin"], bookCount: 3 } },
      ),
      "square",
    );

    expect(card.topAuthor).toBe("Ann Leckie, Iain Banks +2 more");
  });

  it("leaves the top author off when the review has none", () => {
    const card = buildSummaryCard(makeReview(), "square");

    expect(card).not.toHaveProperty("topAuthor");
  });

  it("reports a reached goal against its target", () => {
    const card = buildSummaryCard(
      makeReview({}, { booksFinished: { count: 12, goal: { target: 10, met: true } } }),
      "square",
    );

    expect(card.goalResult).toBe("Goal reached: 12 of 10");
  });

  it("reports an unmet goal for a finished year as missed", () => {
    const card = buildSummaryCard(
      makeReview({ isInProgress: false }, { booksFinished: { count: 8, goal: { target: 10, met: false } } }),
      "square",
    );

    expect(card.goalResult).toBe("Goal missed: 8 of 10");
  });

  it("reports an unmet goal for the year still in progress as in progress", () => {
    const card = buildSummaryCard(
      makeReview({ isInProgress: true }, { booksFinished: { count: 8, goal: { target: 10, met: false } } }),
      "square",
    );

    expect(card.goalResult).toBe("Goal in progress: 8 of 10");
  });

  it("leaves the goal result off when the year has no goal", () => {
    const card = buildSummaryCard(makeReview({}, { booksFinished: { count: 12 } }), "square");

    expect(card).not.toHaveProperty("goalResult");
  });

  it("formats the Finished Book count with thousands separators", () => {
    const card = buildSummaryCard(makeReview({}, { booksFinished: { count: 1200 } }), "square");

    expect(card.booksFinished).toBe("1,200");
  });

  it("formats Pages Read with thousands separators", () => {
    const card = buildSummaryCard(makeReview({}, { pagesRead: { total: 34567 } }), "square");

    expect(card.pagesRead).toBe("34,567");
  });

  it("shows the longest streak in days", () => {
    const card = buildSummaryCard(
      makeReview({}, { longestStreak: { days: 14, start: "2025-03-01", end: "2025-03-14" } }),
      "square",
    );

    expect(card.longestStreak).toBe("14 days");
  });

  it("shows a one-day longest streak in the singular", () => {
    const card = buildSummaryCard(
      makeReview({}, { longestStreak: { days: 1, start: "2025-03-01", end: "2025-03-01" } }),
      "square",
    );

    expect(card.longestStreak).toBe("1 day");
  });

  it("leaves the longest streak off when the year has none", () => {
    const card = buildSummaryCard(makeReview(), "square");

    expect(card).not.toHaveProperty("longestStreak");
  });

  it("shows the top-rated books' covers in the order the review ranks them", () => {
    const topRated = [ratedBook(1, 5), ratedBook(2, 5), ratedBook(3, 4)];
    const card = buildSummaryCard(
      makeReview({}, { highestRated: { rating: 5, books: topRated.slice(0, 2), topRated } }),
      "square",
    );

    expect(card.covers.map((cover) => cover.id)).toEqual([1, 2, 3]);
  });

  it("caps the covers at the format's cover limit", () => {
    const topRated = Array.from({ length: SUMMARY_CARD_FORMAT_SPECS.portrait.maxCovers }, (_, i) =>
      ratedBook(i + 1, 5),
    );
    const review = makeReview({}, { highestRated: { rating: 5, books: topRated, topRated } });

    const card = buildSummaryCard(review, "square");

    expect(card.covers).toHaveLength(SUMMARY_CARD_FORMAT_SPECS.square.maxCovers);
  });

  it("gives the portrait card more covers than the square card", () => {
    const topRated = Array.from({ length: SUMMARY_CARD_FORMAT_SPECS.portrait.maxCovers }, (_, i) =>
      ratedBook(i + 1, 5),
    );
    const review = makeReview({}, { highestRated: { rating: 5, books: topRated, topRated } });

    const card = buildSummaryCard(review, "portrait");

    expect(card.covers.map((cover) => cover.id)).toEqual(topRated.map((book) => book.id));
  });

  it("shows no covers when no Finished Book is rated", () => {
    const card = buildSummaryCard(makeReview(), "square");

    expect(card.covers).toEqual([]);
  });

  describe("in the portrait format", () => {
    it("names the Top Genres in rank order", () => {
      const card = buildSummaryCard(
        makeReview(
          {},
          {
            topGenres: {
              genres: [
                { name: "Science Fiction", bookCount: 5 },
                { name: "Fantasy", bookCount: 3 },
                { name: "Horror", bookCount: 2 },
              ],
            },
          },
        ),
        "portrait",
      );

      expect(card.topGenres).toBe("Science Fiction, Fantasy, Horror");
    });

    it("leaves the Top Genres off when the review has none", () => {
      const card = buildSummaryCard(makeReview(), "portrait");

      expect(card).not.toHaveProperty("topGenres");
    });

    it("names the Completed Series in the order the review lists them", () => {
      const card = buildSummaryCard(
        makeReview({}, { series: { started: [], completed: ["Imperial Radch", "The Expanse"] } }),
        "portrait",
      );

      expect(card.seriesCompleted).toBe("Imperial Radch, The Expanse");
    });

    it("sums up the Completed Series beyond the named ones as more", () => {
      const card = buildSummaryCard(
        makeReview(
          {},
          { series: { started: [], completed: ["Discworld", "Earthsea", "Imperial Radch", "The Expanse"] } },
        ),
        "portrait",
      );

      expect(card.seriesCompleted).toBe("Discworld, Earthsea +2 more");
    });

    it("leaves the Completed Series off when the reader only started series", () => {
      const card = buildSummaryCard(
        makeReview({}, { series: { started: ["The Expanse"], completed: [] } }),
        "portrait",
      );

      expect(card).not.toHaveProperty("seriesCompleted");
    });
  });

  describe("in the square format", () => {
    it("leaves the Top Genres off even when the review has them", () => {
      const card = buildSummaryCard(
        makeReview({}, { topGenres: { genres: [{ name: "Fantasy", bookCount: 3 }] } }),
        "square",
      );

      expect(card).not.toHaveProperty("topGenres");
    });

    it("leaves the Completed Series off even when the reader completed some", () => {
      const card = buildSummaryCard(makeReview({}, { series: { started: [], completed: ["The Expanse"] } }), "square");

      expect(card).not.toHaveProperty("seriesCompleted");
    });
  });
});
