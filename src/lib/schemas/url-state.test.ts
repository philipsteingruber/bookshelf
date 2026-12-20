import { describe, expect, it } from "vitest";

import { serializeLibraryUrl } from "./url-state";

describe("serializeLibraryUrl", () => {
  it("adds no parameters for an empty Genre filter and no year", () => {
    expect(serializeLibraryUrl("/library", { genres: [], finished: null })).toBe("/library");
  });

  it("keeps every chosen Genre in the URL", () => {
    const url = new URL(serializeLibraryUrl("https://bookshelf.example/library", { genres: ["Fantasy", "Horror"] }));

    expect(url.searchParams.get("genres")).toBe("Fantasy,Horror");
  });

  it("keeps the chosen year finished in the URL", () => {
    const url = new URL(serializeLibraryUrl("https://bookshelf.example/library", { finished: 2025 }));

    expect(url.searchParams.get("finished")).toBe("2025");
  });
});
