import { describe, expect, it } from "vitest";

import { makeFinishedBooks, makeReviewInput, makeReviewProgress, READING_THRESHOLD } from "./test-fixtures";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS } from "./year-in-review";

describe("buildYearInReview", () => {
  it("counts the year's days with reading on them", () => {
    // Every Finished Book reads to the end on its shared finish day, so that day is one more reading day
    const books = makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { finishedAt: new Date("2025-06-15T12:00:00Z") });
    const progress = ["2025-03-01T12:00:00Z", "2025-03-02T12:00:00Z"].map((createdAt, index) =>
      makeReviewProgress({ book: books[0], createdAt: new Date(createdAt), progress: (index + 1) * 10 }),
    );

    const result = buildYearInReview(makeReviewInput({ books, progress }));

    expect(result).toMatchObject({ review: { stats: { readingCalendar: { readingDays: 3 } } } });
  });

  it("shades each reading day of the year", () => {
    const books = makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { finishedAt: new Date("2025-06-15T12:00:00Z") });

    const result = buildYearInReview(makeReviewInput({ books }));

    expect(result).toMatchObject({
      review: { stats: { readingCalendar: { days: [{ date: "2025-06-15", pages: 1500, level: 4 }] } } },
    });
  });

  it("dates today for the year in progress", () => {
    // 01:00 UTC on 1 March 2026 is still 28 February in New York
    const books = makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { finishedAt: new Date("2026-02-10T12:00:00Z") });
    const input = makeReviewInput({
      year: 2026,
      now: new Date("2026-03-01T01:00:00Z"),
      books,
      settings: { timezone: "America/New_York", readingThreshold: READING_THRESHOLD },
    });

    const result = buildYearInReview(input);

    expect(result).toMatchObject({ review: { stats: { readingCalendar: { today: "2026-02-28" } } } });
  });

  it("leaves today out for a past year", () => {
    const books = makeFinishedBooks(MINIMUM_FINISHED_BOOKS, { finishedAt: new Date("2025-06-15T12:00:00Z") });

    const result = buildYearInReview(makeReviewInput({ books }));

    if (!result.eligible) throw new Error("expected an eligible year");
    expect(result.review.stats.readingCalendar).not.toHaveProperty("today");
  });

  it("leaves the Reading Calendar out when the year has no reading days", () => {
    // Read to the end the year before, so finishing them in the year credits no pages
    const books = makeFinishedBooks(MINIMUM_FINISHED_BOOKS);
    const progress = books.map((book) =>
      makeReviewProgress({ book, createdAt: new Date("2024-12-20T12:00:00Z"), progress: 100 }),
    );

    const result = buildYearInReview(makeReviewInput({ books, progress }));

    if (!result.eligible) throw new Error("expected an eligible year");
    expect(result.review.stats).not.toHaveProperty("readingCalendar");
  });
});
