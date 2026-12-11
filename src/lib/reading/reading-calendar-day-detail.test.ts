import { describe, expect, it } from "vitest";

import { describeReadingCalendarDay } from "./reading-calendar-day-detail";

describe("describeReadingCalendarDay", () => {
  it("names the day with its weekday, day, month and year", () => {
    const result = describeReadingCalendarDay({ date: "2026-02-04", day: null, isFuture: false });

    expect(result.date).toBe("Wednesday 4 February 2026");
  });

  it("sums up a reading day with its Pages Read", () => {
    const day = { pages: 1250, books: [{ id: 1, title: "Dune", pages: 1250 }] };

    const result = describeReadingCalendarDay({ date: "2026-02-04", day, isFuture: false });

    expect(result.summary).toBe("1,250 pages read");
  });

  it("uses the singular for a day with one page read", () => {
    const day = { pages: 1, books: [{ id: 1, title: "Dune", pages: 1 }] };

    const result = describeReadingCalendarDay({ date: "2026-02-04", day, isFuture: false });

    expect(result.summary).toBe("1 page read");
  });

  it("sums up a past day without reading as no reading", () => {
    const result = describeReadingCalendarDay({ date: "2026-02-04", day: null, isFuture: false });

    expect(result.summary).toBe("No reading");
  });

  it("sums up a day not yet come as no reading yet", () => {
    const result = describeReadingCalendarDay({ date: "2026-12-30", day: null, isFuture: true });

    expect(result.summary).toBe("No reading yet");
  });

  it("lists the day's books with the most pages first", () => {
    const day = {
      pages: 50,
      books: [
        { id: 1, title: "Dune", pages: 10 },
        { id: 2, title: "Emma", pages: 40 },
      ],
    };

    const result = describeReadingCalendarDay({ date: "2026-02-04", day, isFuture: false });

    expect(result.books).toEqual([
      { id: 2, title: "Emma", pages: "40 pages" },
      { id: 1, title: "Dune", pages: "10 pages" },
    ]);
  });

  it("orders books with equal pages by title", () => {
    const day = {
      pages: 20,
      books: [
        { id: 1, title: "Emma", pages: 10 },
        { id: 2, title: "Dune", pages: 10 },
      ],
    };

    const result = describeReadingCalendarDay({ date: "2026-02-04", day, isFuture: false });

    expect(result.books.map((book) => book.title)).toEqual(["Dune", "Emma"]);
  });

  it("labels a reading day with its date, Pages Read, then each book's pages", () => {
    const day = {
      pages: 50,
      books: [
        { id: 1, title: "Dune", pages: 10 },
        { id: 2, title: "Emma", pages: 40 },
      ],
    };

    const result = describeReadingCalendarDay({ date: "2026-02-04", day, isFuture: false });

    expect(result.label).toBe("Wednesday 4 February 2026: 50 pages read. Emma, 40 pages; Dune, 10 pages.");
  });

  it("labels a day without reading with its date, followed by no reading", () => {
    const result = describeReadingCalendarDay({ date: "2026-02-04", day: null, isFuture: false });

    expect(result.label).toBe("Wednesday 4 February 2026: No reading.");
  });
});
