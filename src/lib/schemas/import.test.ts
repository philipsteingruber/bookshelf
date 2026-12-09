import { describe, expect, it } from "vitest";

import { importJSONSchema } from "./import";

// An export made before ADR 0002 dropped the reread columns.
const olderExport = {
  user: null,
  books: [
    {
      id: 1,
      title: "Dune",
      titleSort: "Dune",
      author: "Frank Herbert",
      authorSort: "Herbert, Frank",
      pageCount: 412,
      progress: 100,
      rating: null,
      goodreadsRating: null,
      goodreadsUrl: null,
      googleBooksUrl: null,
      review: null,
      coverUrl: null,
      isbn: null,
      series: null,
      seriesIndex: null,
      publishedYear: null,
      summary: null,
      status: "READ",
      userId: "cjld2cjxh0000qzrmn831i7rn",
      startedAt: null,
      finishedAt: "2025-02-01T00:00:00.000Z",
      previousFinishedAt: ["2024-03-01T00:00:00.000Z"],
      rereadAt: "2024-12-01T00:00:00.000Z",
      createdAt: "2024-01-01T00:00:00.000Z",
      updatedAt: "2025-02-01T00:00:00.000Z",
    },
  ],
  readingProgress: [],
  readingGoals: [],
  userStats: null,
  exportDate: "2025-02-02T00:00:00.000Z",
};

describe("importJSONSchema", () => {
  it("accepts an older export whose books still carry reread fields", () => {
    expect(importJSONSchema.safeParse(olderExport).success).toBe(true);
  });

  it("drops the reread fields from an older export's books", () => {
    const parsed = importJSONSchema.parse(olderExport);
    expect(parsed.books[0]).not.toHaveProperty("previousFinishedAt");
    expect(parsed.books[0]).not.toHaveProperty("rereadAt");
  });
});
