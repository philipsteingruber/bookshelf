import { describe, expect, it } from "vitest";

import { makeFinishedBooks, makeReviewInput } from "./test-fixtures";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS } from "./year-in-review";

const MINIMUM = MINIMUM_FINISHED_BOOKS;

describe("booksFinishedStat", () => {
  it("reports the goal as met when the Finished Book count reaches it", () => {
    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM), goal: MINIMUM }));

    expect(result).toMatchObject({ review: { stats: { booksFinished: { goal: { target: MINIMUM, met: true } } } } });
  });

  it("reports the goal as missed when the Finished Book count falls short of it", () => {
    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM), goal: MINIMUM + 1 }));

    expect(result).toMatchObject({
      review: { stats: { booksFinished: { goal: { target: MINIMUM + 1, met: false } } } },
    });
  });

  it("leaves the goal result out when the year has no goal", () => {
    const result = buildYearInReview(makeReviewInput({ books: makeFinishedBooks(MINIMUM), goal: null }));

    if (!result.eligible) throw new Error("expected an eligible year");
    expect(result.review.stats.booksFinished).not.toHaveProperty("goal");
  });
});
