import { describe, expect, it } from "vitest";

import { toGenreNames } from "./genre-allowlist";

describe("toGenreNames", () => {
  it("keeps a tag that is a canonical genre", () => {
    expect(toGenreNames(["Fantasy"])).toEqual(["Fantasy"]);
  });

  it("ignores a tag that is not on the allowlist", () => {
    expect(toGenreNames(["Fantasy", "Fiction / Epic"])).toEqual(["Fantasy"]);
  });

  it("ignores the Uncategorized tag", () => {
    expect(toGenreNames(["Uncategorized"])).toEqual([]);
  });

  it("stores a tag that differs from a canonical genre only in case under the canonical spelling", () => {
    expect(toGenreNames(["science FICTION"])).toEqual(["Science Fiction"]);
  });

  it("returns a genre once when two tags differ from it only in case", () => {
    expect(toGenreNames(["horror", "Horror"])).toEqual(["Horror"]);
  });
});
