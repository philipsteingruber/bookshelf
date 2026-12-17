import { describe, expect, it } from "vitest";

import type { AbandonedReviewProgress } from "./abandoned";
import { buildAbandonedStat } from "./abandoned";
import { makeFinishedBooks, makeReviewInput, makeReviewProgress } from "./test-fixtures";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS, type YearInReviewInputProgress } from "./year-in-review";

const makeAbandonment = ({
  bookId = 1,
  createdAt = new Date("2025-06-15T12:00:00Z"),
  finishedAt = null,
  kind = "ABANDONMENT",
}: {
  bookId?: number;
  createdAt?: Date;
  finishedAt?: Date | null;
  kind?: AbandonedReviewProgress["kind"];
} = {}): AbandonedReviewProgress => ({ bookId, kind, createdAt, book: { finishedAt } });

const buildCount = (year: number, progress: AbandonedReviewProgress[], timezone = "UTC"): number =>
  buildAbandonedStat({ year, progress, settings: { timezone } }).count;

describe("buildAbandonedStat", () => {
  it("counts each book with an Abandonment entry in the year", () => {
    const progress = [makeAbandonment({ bookId: 1 }), makeAbandonment({ bookId: 2 })];

    expect(buildCount(2025, progress)).toBe(2);
  });

  it("does not count a book abandoned in a different year", () => {
    const progress = [
      makeAbandonment({ bookId: 1 }),
      makeAbandonment({ bookId: 2, createdAt: new Date("2024-06-15") }),
    ];

    expect(buildCount(2025, progress)).toBe(1);
  });

  it("places a book abandoned on New Year's Eve in the reader's timezone in the year it was abandoned there", () => {
    // 23:30 on 31 Dec 2025 in New York is already 2026 in UTC.
    const progress = [makeAbandonment({ createdAt: new Date("2026-01-01T04:30:00Z") })];

    expect(buildCount(2025, progress, "America/New_York")).toBe(1);
  });

  it("does not count plain progress entries as abandonments", () => {
    const progress = [makeAbandonment({ kind: "PROGRESS" })];

    expect(buildCount(2025, progress)).toBe(0);
  });

  it("still counts a book abandoned in the year after it was finished in a later year", () => {
    const progress = [makeAbandonment({ finishedAt: new Date("2026-02-01T12:00:00Z") })];

    expect(buildCount(2025, progress)).toBe(1);
  });

  it("still counts a book abandoned in the year after it was restarted in a later year", () => {
    const progress = [
      makeAbandonment(),
      makeAbandonment({ kind: "RESTART", createdAt: new Date("2026-02-01T12:00:00Z") }),
    ];

    expect(buildCount(2025, progress)).toBe(1);
  });

  it("does not count a Restart entry as an abandonment", () => {
    const progress = [makeAbandonment({ kind: "RESTART" })];

    expect(buildCount(2025, progress)).toBe(0);
  });

  it("counts a book abandoned in two years in each of them", () => {
    const progress = [
      makeAbandonment({ createdAt: new Date("2024-06-15T12:00:00Z") }),
      makeAbandonment({ createdAt: new Date("2025-06-15T12:00:00Z") }),
    ];

    expect([buildCount(2024, progress), buildCount(2025, progress)]).toEqual([1, 1]);
  });

  it("counts a book abandoned twice in one year once", () => {
    const progress = [
      makeAbandonment({ createdAt: new Date("2025-03-15T12:00:00Z") }),
      makeAbandonment({ createdAt: new Date("2025-09-15T12:00:00Z") }),
    ];

    expect(buildCount(2025, progress)).toBe(1);
  });

  it("does not count a book finished in the same year it was abandoned", () => {
    const progress = [makeAbandonment({ finishedAt: new Date("2025-11-01T12:00:00Z") })];

    expect(buildCount(2025, progress)).toBe(0);
  });

  it("reports zero when no book was abandoned in the year", () => {
    expect(buildCount(2025, [])).toBe(0);
  });
});

describe("buildYearInReview", () => {
  const abandonment = (id: number): YearInReviewInputProgress =>
    makeReviewProgress({
      kind: "ABANDONMENT",
      createdAt: new Date("2025-03-10T12:00:00Z"),
      book: { id, status: "DNF", pageCount: 300, title: `Book ${id}`, finishedAt: null },
    });

  it("reports the year's Abandoned Book count", () => {
    const result = buildYearInReview(
      makeReviewInput({
        books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS),
        progress: [abandonment(98), abandonment(99)],
      }),
    );

    expect(result).toMatchObject({ review: { stats: { abandoned: { count: 2 } } } });
  });

  it("reports zero Abandoned Books rather than leaving the stat out", () => {
    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS) }));

    expect(result).toMatchObject({ review: { stats: { abandoned: { count: 0 } } } });
  });
});
