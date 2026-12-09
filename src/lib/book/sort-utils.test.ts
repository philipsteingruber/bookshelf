import { describe, expect, it } from "vitest";

import { toOrderBy } from "./sort-utils";

describe("toOrderBy", () => {
  it("maps title to titleSort", () => {
    expect(toOrderBy("title", "asc")).toEqual({ titleSort: "asc" });
    expect(toOrderBy("title", "desc")).toEqual({ titleSort: "desc" });
  });

  it("maps author to authorSort", () => {
    expect(toOrderBy("author", "asc")).toEqual({ authorSort: "asc" });
    expect(toOrderBy("author", "desc")).toEqual({ authorSort: "desc" });
  });

  it("sorts series by series name, then series index, then title", () => {
    expect(toOrderBy("series", "asc")).toEqual([
      { series: { nameSort: "asc" } },
      { seriesIndex: "asc" },
      { titleSort: "asc" },
    ]);
    // direction is ignored for series (always asc by convention)
    expect(toOrderBy("series", "desc")).toEqual([
      { series: { nameSort: "asc" } },
      { seriesIndex: "asc" },
      { titleSort: "asc" },
    ]);
  });

  it("sorts finishedAt with nulls last, then by title", () => {
    expect(toOrderBy("finishedAt", "desc")).toEqual([
      { finishedAt: { sort: "desc", nulls: "last" } },
      { titleSort: "asc" },
    ]);
    expect(toOrderBy("finishedAt", "asc")).toEqual([
      { finishedAt: { sort: "asc", nulls: "last" } },
      { titleSort: "asc" },
    ]);
  });

  it("passes direction directly for createdAt", () => {
    expect(toOrderBy("createdAt", "desc")).toEqual({ createdAt: "desc" });
  });

  it("passes direction directly for updatedAt", () => {
    expect(toOrderBy("updatedAt", "desc")).toEqual({ updatedAt: "desc" });
  });

  it("passes direction directly for rating", () => {
    expect(toOrderBy("rating", "desc")).toEqual({ rating: "desc" });
  });

  it("returns nulls-last object for pageCount", () => {
    expect(toOrderBy("pageCount", "asc")).toEqual({ pageCount: { sort: "asc", nulls: "last" } });
    expect(toOrderBy("pageCount", "desc")).toEqual({ pageCount: { sort: "desc", nulls: "last" } });
  });
});
