import { describe, expect, it } from "vitest";

import type { PagesReadBook, PagesReadInput, PagesReadProgress } from "./pages-read";
import { buildPagesReadStats } from "./pages-read";

const makeBook = (overrides: Partial<PagesReadBook> = {}): PagesReadBook => ({
  id: 1,
  status: "READING",
  pageCount: 200,
  finishedAt: null,
  ...overrides,
});

const makeProgress = (progress: number, createdAt: string, bookId = 1): PagesReadProgress => ({
  bookId,
  progress,
  createdAt: new Date(createdAt),
});

const makeInput = (overrides: Partial<PagesReadInput> = {}): PagesReadInput => ({
  year: 2025,
  timezone: "UTC",
  books: [],
  progress: [],
  ...overrides,
});

describe("buildPagesReadStats", () => {
  it("sums the pages progressed through in the year", () => {
    const result = buildPagesReadStats(
      makeInput({
        books: [makeBook()],
        progress: [makeProgress(10, "2025-03-01T12:00:00Z"), makeProgress(25, "2025-03-02T12:00:00Z")],
      }),
    );

    expect(result.pagesRead.total).toBe(50);
  });

  it("credits only the pages read in the year to a book read across two years", () => {
    // 100 pages read in December 2024, the next 60 in January 2025
    const result = buildPagesReadStats(
      makeInput({
        books: [makeBook()],
        progress: [makeProgress(50, "2024-12-20T12:00:00Z"), makeProgress(80, "2025-01-05T12:00:00Z")],
      }),
    );

    expect(result.pagesRead.total).toBe(60);
  });

  describe("Finished Book remainder", () => {
    it("credits the pages left after the last logged progress of a book finished in the year", () => {
      const result = buildPagesReadStats(
        makeInput({
          books: [makeBook({ status: "READ", finishedAt: new Date("2025-03-10T12:00:00Z") })],
          progress: [makeProgress(60, "2025-03-01T12:00:00Z")],
        }),
      );

      expect(result.pagesRead.total).toBe(200);
    });

    it("credits every page of a book marked as read without logged progress", () => {
      const result = buildPagesReadStats(
        makeInput({ books: [makeBook({ status: "READ", finishedAt: new Date("2025-03-10T12:00:00Z") })] }),
      );

      expect(result.pagesRead.total).toBe(200);
    });

    it("credits the remainder of a book finished in the next year to that year", () => {
      const result = buildPagesReadStats(
        makeInput({
          books: [makeBook({ status: "READ", finishedAt: new Date("2026-01-10T12:00:00Z") })],
          progress: [makeProgress(60, "2025-12-01T12:00:00Z")],
        }),
      );

      expect(result.pagesRead.total).toBe(120);
    });

    it("credits the remainder of a book started in the previous year to the year it was finished", () => {
      const result = buildPagesReadStats(
        makeInput({
          books: [makeBook({ status: "READ", finishedAt: new Date("2025-01-10T12:00:00Z") })],
          progress: [makeProgress(60, "2024-12-01T12:00:00Z")],
        }),
      );

      expect(result.pagesRead.total).toBe(80);
    });

    it("credits no remainder to a book that is not finished", () => {
      const result = buildPagesReadStats(
        makeInput({
          books: [makeBook({ status: "DNF", finishedAt: new Date("2025-03-10T12:00:00Z") })],
          progress: [makeProgress(60, "2025-03-01T12:00:00Z")],
        }),
      );

      expect(result.pagesRead.total).toBe(120);
    });
  });

  it("counts pages of a finished book below the Reading Threshold", () => {
    // Pages Read takes no threshold: a short book marked as read contributes all its pages
    const result = buildPagesReadStats(
      makeInput({
        books: [makeBook({ status: "READ", pageCount: 40, finishedAt: new Date("2025-03-10T12:00:00Z") })],
      }),
    );

    expect(result.pagesRead.total).toBe(40);
  });

  it("counts nothing for a book without a page count", () => {
    const result = buildPagesReadStats(
      makeInput({
        books: [makeBook({ pageCount: null })],
        progress: [makeProgress(60, "2025-03-01T12:00:00Z")],
      }),
    );

    expect(result.pagesRead.total).toBe(0);
  });

  it("does not take pages away when progress is corrected downward", () => {
    const result = buildPagesReadStats(
      makeInput({
        books: [makeBook()],
        progress: [makeProgress(60, "2025-03-01T12:00:00Z"), makeProgress(50, "2025-03-02T12:00:00Z")],
      }),
    );

    expect(result.pagesRead.total).toBe(120);
  });

  it("assigns progress to the year it was logged in the reader's timezone", () => {
    // 03:00 UTC on New Year's Day 2025 is still New Year's Eve 2024 in New York
    const result = buildPagesReadStats(
      makeInput({
        timezone: "America/New_York",
        books: [makeBook()],
        progress: [makeProgress(50, "2025-01-01T03:00:00Z"), makeProgress(80, "2025-01-02T12:00:00Z")],
      }),
    );

    expect(result.pagesRead.total).toBe(60);
  });

  describe("busiest month", () => {
    it("reports the month with the most Pages Read", () => {
      const result = buildPagesReadStats(
        makeInput({
          books: [makeBook()],
          progress: [
            makeProgress(10, "2025-02-10T12:00:00Z"),
            makeProgress(40, "2025-05-10T12:00:00Z"),
            makeProgress(50, "2025-09-10T12:00:00Z"),
          ],
        }),
      );

      expect(result.busiestMonth).toEqual({ month: 5, pages: 60 });
    });

    it("adds up the pages of every book read in a month", () => {
      const result = buildPagesReadStats(
        makeInput({
          books: [makeBook({ id: 1 }), makeBook({ id: 2 })],
          progress: [
            makeProgress(30, "2025-02-10T12:00:00Z", 1),
            makeProgress(50, "2025-05-10T12:00:00Z", 1),
            makeProgress(20, "2025-05-20T12:00:00Z", 2),
          ],
        }),
      );

      // Neither book alone outreads February in May; together they do
      expect(result.busiestMonth).toEqual({ month: 5, pages: 80 });
    });

    it("counts a finished book's remainder in the month it was finished", () => {
      const result = buildPagesReadStats(
        makeInput({
          books: [makeBook({ status: "READ", finishedAt: new Date("2025-07-01T12:00:00Z") })],
          progress: [makeProgress(40, "2025-06-10T12:00:00Z")],
        }),
      );

      expect(result.busiestMonth).toEqual({ month: 7, pages: 120 });
    });

    it("assigns pages to the month they were read in the reader's timezone", () => {
      // 02:00 UTC on 1 July is still 30 June in New York
      const result = buildPagesReadStats(
        makeInput({
          timezone: "America/New_York",
          books: [makeBook()],
          progress: [makeProgress(10, "2025-06-10T12:00:00Z"), makeProgress(50, "2025-07-01T02:00:00Z")],
        }),
      );

      expect(result.busiestMonth).toEqual({ month: 6, pages: 100 });
    });

    it("picks the earliest of months tied on Pages Read", () => {
      const result = buildPagesReadStats(
        makeInput({
          books: [makeBook()],
          progress: [makeProgress(20, "2025-08-10T12:00:00Z"), makeProgress(40, "2025-09-10T12:00:00Z")],
        }),
      );

      expect(result.busiestMonth).toEqual({ month: 8, pages: 40 });
    });

    it("leaves the busiest month out of a year without Pages Read", () => {
      const result = buildPagesReadStats(makeInput());

      expect(result).not.toHaveProperty("busiestMonth");
    });
  });
});
