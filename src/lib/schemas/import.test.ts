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

  it("reads an empty-string ISBN as no ISBN", () => {
    const parsed = importJSONSchema.parse({ ...olderExport, books: [{ ...olderExport.books[0], isbn: "" }] });
    expect(parsed.books[0]?.isbn).toBeNull();
  });

  it("trims the whitespace around a series name", () => {
    const parsed = importJSONSchema.parse({ ...olderExport, books: [{ ...olderExport.books[0], series: " Saga " }] });
    expect(parsed.books[0]?.series).toBe("Saga");
  });

  it("reads a whitespace-only series name as no series", () => {
    const parsed = importJSONSchema.parse({ ...olderExport, books: [{ ...olderExport.books[0], series: "  " }] });
    expect(parsed.books[0]?.series).toBeNull();
  });

  it("accepts an export made after the reading stats left the export format", () => {
    const { userStats: _userStats, ...currentExport } = olderExport;
    expect(importJSONSchema.safeParse(currentExport).success).toBe(true);
  });

  it("accepts an older export that still carries reading stats", () => {
    const exportWithStats = {
      ...olderExport,
      userStats: {
        id: "cjld2cjxh0000qzrmn831i7ro",
        currentStreak: 3,
        longestStreak: 12,
        lastQualifyingReadingDate: "2025-02-01T00:00:00.000Z",
        lastReadingDate: "2025-02-01T00:00:00.000Z",
        totalPagesRead: 412,
        totalActiveDays: 20,
        updatedAt: "2025-02-01T00:00:00.000Z",
      },
    };
    expect(importJSONSchema.safeParse(exportWithStats).success).toBe(true);
  });
});
