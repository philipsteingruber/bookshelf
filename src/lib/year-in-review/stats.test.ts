import { describe, expect, it } from "vitest";

import { reviewBookSelect } from "./stats";

describe("reviewBookSelect", () => {
  it("selects every field the stat modules read, with credited authors in credited order", () => {
    // Pinned because the modules' selects merge shallowly: two stats selecting one relation differently
    // would silently keep only the later fragment.
    expect(reviewBookSelect).toEqual({
      id: true,
      status: true,
      pageCount: true,
      finishedAt: true,
      title: true,
      author: true,
      coverUrl: true,
      rating: true,
      dnfAt: true,
      series: { select: { id: true, name: true } },
      authors: { orderBy: { order: "asc" }, select: { author: { select: { id: true, name: true } } } },
      genres: { select: { name: true, isPrivate: true } },
    });
  });
});
