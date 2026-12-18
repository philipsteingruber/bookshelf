import { describe, expect, it } from "vitest";

import { isLookupFailure, isLookupOutage, resolveIsbn, type LookupResult, type Searcher } from "./isbn-lookup";

const book = { title: "The Example", author: "Ada Writer" };
const hit = (title = "The Example"): { isbn: string; matchTitle: string } => ({
  isbn: "9780306406157",
  matchTitle: title,
});

const found = (source: string, title?: string): Searcher => ({
  source,
  search: async () => hit(title),
});
const empty = (source: string): Searcher => ({ source, search: async () => null });
const broken = (source: string): Searcher => ({
  source,
  search: async () => {
    throw new Error("HTTP 503");
  },
});

describe("resolveIsbn", () => {
  it("returns an exact match from the first service that finds one", async () => {
    const result = await resolveIsbn(book, [found("openlibrary"), found("google")]);

    expect(result.confidence).toBe("exact");
    expect(result.match?.source).toBe("openlibrary");
  });

  it("falls back to the next service when the first one errors", async () => {
    const result = await resolveIsbn(book, [broken("openlibrary"), found("google")]);

    expect(result.match?.source).toBe("google");
    expect(result.failures).toEqual(["openlibrary: HTTP 503"]);
  });

  it("flags a match whose title differs as suspicious", async () => {
    const result = await resolveIsbn(book, [found("openlibrary", "Completely Different Words")]);

    expect(result.confidence).toBe("suspicious");
  });

  it("records not found without a failure when every service answers empty", async () => {
    const result = await resolveIsbn(book, [empty("openlibrary"), empty("google")]);

    expect(result.confidence).toBe("none");
    expect(result.failures).toEqual([]);
    expect(isLookupFailure(result)).toBe(false);
  });

  it("counts a service error as a failure, not as not-found", async () => {
    const result = await resolveIsbn(book, [broken("openlibrary")]);

    expect(result.match).toBeNull();
    expect(isLookupFailure(result)).toBe(true);
  });

  it("does not count a failure when another service answered not-found", async () => {
    const result = await resolveIsbn(book, [broken("openlibrary"), empty("google")]);

    expect(isLookupFailure(result)).toBe(false);
  });
});

describe("isLookupOutage", () => {
  const failed: LookupResult = { match: null, confidence: "none", failures: ["x: boom"], attempted: 1 };
  const notFound: LookupResult = { match: null, confidence: "none", failures: [], attempted: 1 };

  it("is true when every book's lookups failed", () => {
    expect(isLookupOutage([failed, failed])).toBe(true);
  });

  it("is false when at least one book got a real answer", () => {
    expect(isLookupOutage([failed, notFound])).toBe(false);
  });

  it("is false when there was nothing to look up", () => {
    expect(isLookupOutage([])).toBe(false);
  });
});
