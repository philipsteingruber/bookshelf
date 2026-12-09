import { describe, expect, it } from "vitest";

import { makeFinishedBooks, makeReviewInput } from "./test-fixtures";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS } from "./year-in-review";

describe("buildYearInReview", () => {
  it("reports the goal as met when the Finished Book count reaches it", () => {
    const result = buildYearInReview(
      makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS), goal: MINIMUM_FINISHED_BOOKS }),
    );

    expect(result).toMatchObject({
      review: { stats: { booksFinished: { goal: { target: MINIMUM_FINISHED_BOOKS, met: true } } } },
    });
  });

  it("reports the goal as missed when the Finished Book count falls short of it", () => {
    const result = buildYearInReview(
      makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS), goal: MINIMUM_FINISHED_BOOKS + 1 }),
    );

    expect(result).toMatchObject({
      review: { stats: { booksFinished: { goal: { target: MINIMUM_FINISHED_BOOKS + 1, met: false } } } },
    });
  });

  it("leaves the goal result out when the year has no goal", () => {
    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM_FINISHED_BOOKS), goal: null }));

    if (!result.eligible) throw new Error("expected an eligible year");
    expect(result.review.stats.booksFinished).not.toHaveProperty("goal");
  });
});
