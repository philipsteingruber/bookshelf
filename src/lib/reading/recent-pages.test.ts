import { describe, expect, it } from "vitest";

import type { ReadingCalendarBook, ReadingCalendarProgress } from "./reading-calendar";
import { buildRecentPages } from "./recent-pages";

const book: ReadingCalendarBook = { id: 1, status: "READING", pageCount: 1000, finishedAt: null };

/** Progress entries of the one book, each adding `pages` pages (a 1000-page book: 0.1% per page). */
const readingOn = (days: { at: string; pages: number }[]): ReadingCalendarProgress[] => {
  let total = 0;
  return days.map(({ at, pages }) => {
    total += pages;
    return { bookId: 1, progress: total / 10, kind: "PROGRESS", createdAt: new Date(at) };
  });
};

// Tuesday 2026-03-10: the current week starts Monday 2026-03-09
const now = new Date("2026-03-10T12:00:00Z");

describe("buildRecentPages", () => {
  it("credits the pages read today to today", () => {
    const result = buildRecentPages({
      now,
      timezone: "UTC",
      books: [book],
      progress: readingOn([{ at: "2026-03-10T08:00:00Z", pages: 25 }]),
    });

    expect(result.pagesToday).toBe(25);
  });

  it("credits the pages read the day before to yesterday", () => {
    const result = buildRecentPages({
      now,
      timezone: "UTC",
      books: [book],
      progress: readingOn([{ at: "2026-03-09T08:00:00Z", pages: 40 }]),
    });

    expect(result.pagesYesterday).toBe(40);
  });

  it("splits today from yesterday at midnight in the reader's timezone", () => {
    // 00:30 on 2026-03-10 in Stockholm (UTC+1) is still 2026-03-09 in UTC
    const result = buildRecentPages({
      now,
      timezone: "Europe/Stockholm",
      books: [book],
      progress: readingOn([{ at: "2026-03-09T23:30:00Z", pages: 15 }]),
    });

    expect(result.pagesToday).toBe(15);
  });

  it("sums the current week's pages from Monday on", () => {
    const result = buildRecentPages({
      now,
      timezone: "UTC",
      books: [book],
      progress: readingOn([
        { at: "2026-03-08T12:00:00Z", pages: 10 },
        { at: "2026-03-09T12:00:00Z", pages: 20 },
        { at: "2026-03-10T08:00:00Z", pages: 30 },
      ]),
    });

    expect(result.pagesThisWeek).toBe(50);
  });

  it("sums last week's pages separately from this week's", () => {
    const result = buildRecentPages({
      now,
      timezone: "UTC",
      books: [book],
      progress: readingOn([
        { at: "2026-03-03T12:00:00Z", pages: 10 },
        { at: "2026-03-05T12:00:00Z", pages: 20 },
        { at: "2026-03-10T08:00:00Z", pages: 30 },
      ]),
    });

    expect(result.pagesLastWeek).toBe(30);
  });

  it("credits a Read book's unlogged pages to the day it was finished", () => {
    const finished: ReadingCalendarBook = {
      id: 1,
      status: "READ",
      pageCount: 1000,
      finishedAt: new Date("2026-03-10T09:00:00Z"),
    };

    const result = buildRecentPages({
      now,
      timezone: "UTC",
      books: [finished],
      progress: readingOn([{ at: "2026-03-09T08:00:00Z", pages: 900 }]),
    });

    expect(result).toMatchObject({ pagesYesterday: 900, pagesToday: 100, pagesThisWeek: 1000 });
  });

  describe("average pages per day", () => {
    it("credits a book started before the average's window only the pages read inside it", () => {
      const result = buildRecentPages({
        now,
        timezone: "UTC",
        books: [book],
        progress: readingOn([
          { at: "2025-11-01T12:00:00Z", pages: 500 },
          { at: "2026-03-01T12:00:00Z", pages: 40 },
          { at: "2026-03-05T12:00:00Z", pages: 20 },
        ]),
      });

      expect(result.averagePagesPerDay).toBe(30);
    });

    it("counts a finish day with no logged progress as a reading day with the book's unlogged pages", () => {
      const finished: ReadingCalendarBook = {
        id: 1,
        status: "READ",
        pageCount: 1000,
        finishedAt: new Date("2026-03-07T09:00:00Z"),
      };

      const result = buildRecentPages({
        now,
        timezone: "UTC",
        books: [finished],
        progress: readingOn([{ at: "2026-03-01T12:00:00Z", pages: 900 }]),
      });

      // 900 pages on the 1st and the unlogged 100 on the 7th: two reading days
      expect(result.averagePagesPerDay).toBe(500);
    });

    it("leaves reading days before the average's window out of the average", () => {
      // The 90 days end on 2026-03-10, so they start on 2025-12-11
      const result = buildRecentPages({
        now,
        timezone: "UTC",
        books: [book],
        progress: readingOn([
          { at: "2025-12-10T12:00:00Z", pages: 400 },
          { at: "2025-12-11T12:00:00Z", pages: 10 },
        ]),
      });

      expect(result.averagePagesPerDay).toBe(10);
    });
  });

  describe("pages per week", () => {
    it("spreads the window's pages over its calendar weeks, reading days or not", () => {
      const result = buildRecentPages({
        now,
        timezone: "UTC",
        books: [book],
        progress: readingOn([{ at: "2026-03-01T12:00:00Z", pages: 900 }]),
      });

      // 900 pages over 90 / 7 weeks
      expect(result.pagesPerWeek).toBe(70);
    });
  });
});
