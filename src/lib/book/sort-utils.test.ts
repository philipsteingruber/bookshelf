import { describe, expect, it } from "vitest";

import { SORTABLE_FIELDS } from "@/lib/schemas/book-filters";

import { toOrderBy } from "./sort-utils";

describe("toOrderBy", () => {
  const cases = SORTABLE_FIELDS.flatMap((field) =>
    (["asc", "desc"] as const).map((direction) => ({ field, direction })),
  );

  it.each(cases)(
    "ends the $field $direction sort with ascending id as a unique tie-breaker",
    ({ field, direction }) => {
      expect(toOrderBy(field, direction).at(-1)).toEqual({ id: "asc" });
    },
  );

  it("maps title to titleSort", () => {
    expect(toOrderBy("title", "asc")).toEqual([{ titleSort: "asc" }, { id: "asc" }]);
    expect(toOrderBy("title", "desc")).toEqual([{ titleSort: "desc" }, { id: "asc" }]);
  });

  it("maps author to authorSort", () => {
    expect(toOrderBy("author", "asc")).toEqual([{ authorSort: "asc" }, { id: "asc" }]);
    expect(toOrderBy("author", "desc")).toEqual([{ authorSort: "desc" }, { id: "asc" }]);
  });

  it("sorts series by series name, then series index, then title", () => {
    expect(toOrderBy("series", "asc")).toEqual([
      { series: { nameSort: "asc" } },
      { seriesIndex: "asc" },
      { titleSort: "asc" },
      { id: "asc" },
    ]);
  });

  it("ignores the requested direction for series", () => {
    expect(toOrderBy("series", "desc")).toEqual(toOrderBy("series", "asc"));
  });

  it("sorts finishedAt with nulls last, then by title", () => {
    expect(toOrderBy("finishedAt", "desc")).toEqual([
      { finishedAt: { sort: "desc", nulls: "last" } },
      { titleSort: "asc" },
      { id: "asc" },
    ]);
    expect(toOrderBy("finishedAt", "asc")).toEqual([
      { finishedAt: { sort: "asc", nulls: "last" } },
      { titleSort: "asc" },
      { id: "asc" },
    ]);
  });

  it("passes direction directly for createdAt", () => {
    expect(toOrderBy("createdAt", "desc")).toEqual([{ createdAt: "desc" }, { id: "asc" }]);
  });

  it("passes direction directly for updatedAt", () => {
    expect(toOrderBy("updatedAt", "desc")).toEqual([{ updatedAt: "desc" }, { id: "asc" }]);
  });

  it("passes direction directly for rating", () => {
    expect(toOrderBy("rating", "desc")).toEqual([{ rating: "desc" }, { id: "asc" }]);
  });

  it("sorts pageCount with nulls last", () => {
    expect(toOrderBy("pageCount", "asc")).toEqual([{ pageCount: { sort: "asc", nulls: "last" } }, { id: "asc" }]);
    expect(toOrderBy("pageCount", "desc")).toEqual([{ pageCount: { sort: "desc", nulls: "last" } }, { id: "asc" }]);
  });
});
