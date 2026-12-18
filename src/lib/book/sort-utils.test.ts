import { describe, expect, it } from "vitest";

import type { SortableField, SortDirection } from "@/lib/schemas/book-filters";

import { toOrderBy } from "./sort-utils";

describe("toOrderBy", () => {
  // The tie-breaker is pinned once, by the test below; the per-field tests check what comes before it.
  const keysBeforeTieBreaker = (field: SortableField, direction: SortDirection): ReturnType<typeof toOrderBy> =>
    toOrderBy(field, direction).slice(0, -1);

  it("ends a sort with ascending id as a unique tie-breaker", () => {
    expect(toOrderBy("rating", "desc").at(-1)).toEqual({ id: "asc" });
  });

  it("maps title to titleSort", () => {
    expect(keysBeforeTieBreaker("title", "asc")).toEqual([{ titleSort: "asc" }]);
    expect(keysBeforeTieBreaker("title", "desc")).toEqual([{ titleSort: "desc" }]);
  });

  it("maps author to authorSort", () => {
    expect(keysBeforeTieBreaker("author", "asc")).toEqual([{ authorSort: "asc" }]);
    expect(keysBeforeTieBreaker("author", "desc")).toEqual([{ authorSort: "desc" }]);
  });

  it("sorts series by series name, then series index, then title", () => {
    expect(keysBeforeTieBreaker("series", "asc")).toEqual([
      { series: { nameSort: "asc" } },
      { seriesIndex: "asc" },
      { titleSort: "asc" },
    ]);
  });

  it("ignores the requested direction for series", () => {
    expect(toOrderBy("series", "desc")).toEqual(toOrderBy("series", "asc"));
  });

  it("sorts finishedAt with nulls last, then by title", () => {
    expect(keysBeforeTieBreaker("finishedAt", "desc")).toEqual([
      { finishedAt: { sort: "desc", nulls: "last" } },
      { titleSort: "asc" },
    ]);
    expect(keysBeforeTieBreaker("finishedAt", "asc")).toEqual([
      { finishedAt: { sort: "asc", nulls: "last" } },
      { titleSort: "asc" },
    ]);
  });

  it("passes direction directly for createdAt", () => {
    expect(keysBeforeTieBreaker("createdAt", "desc")).toEqual([{ createdAt: "desc" }]);
  });

  it("passes direction directly for updatedAt", () => {
    expect(keysBeforeTieBreaker("updatedAt", "desc")).toEqual([{ updatedAt: "desc" }]);
  });

  it("passes direction directly for rating", () => {
    expect(keysBeforeTieBreaker("rating", "desc")).toEqual([{ rating: "desc" }]);
  });

  it("sorts pageCount with nulls last", () => {
    expect(keysBeforeTieBreaker("pageCount", "asc")).toEqual([{ pageCount: { sort: "asc", nulls: "last" } }]);
    expect(keysBeforeTieBreaker("pageCount", "desc")).toEqual([{ pageCount: { sort: "desc", nulls: "last" } }]);
  });
});
