import { describe, expect, it } from "vitest";

import { buildSeriesStat, type SeriesReviewBook, type SeriesStat } from "./series";
import { makeFinishedBooks, makeReviewBook, makeReviewInput, READING_THRESHOLD } from "./test-fixtures";
import { buildYearInReview, MINIMUM_FINISHED_BOOKS, type YearInReviewInputBook } from "./year-in-review";

const settings = { timezone: "UTC", readingThreshold: READING_THRESHOLD };

const earthsea = { id: "series-earthsea", name: "Earthsea" };
const discworld = { id: "series-discworld", name: "Discworld" };

/** A READ book of the given series, finished on the given date. */
const finishedIn = (series: SeriesReviewBook["series"], finishedAt: string): SeriesReviewBook => ({
  status: "READ",
  finishedAt: new Date(finishedAt),
  series,
});

const unreadIn = (series: SeriesReviewBook["series"]): SeriesReviewBook => ({
  status: "TO_READ",
  finishedAt: null,
  series,
});

/** The year's Started Series, or none when the stat is absent. */
const startedIn = (year: number, books: SeriesReviewBook[], timezone = "UTC"): string[] =>
  buildSeriesStat({ year, books, settings: { ...settings, timezone } })?.started ?? [];

/** The year's Completed Series, or none when the stat is absent. */
const completedIn = (year: number, books: SeriesReviewBook[], timezone = "UTC"): string[] =>
  buildSeriesStat({ year, books, settings: { ...settings, timezone } })?.completed ?? [];

describe("buildSeriesStat", () => {
  it("counts a series as started when its first READ book falls in the year", () => {
    const books = [finishedIn(earthsea, "2025-03-01T12:00:00Z")];

    expect(startedIn(2025, books)).toEqual(["Earthsea"]);
  });

  it("does not count a series as started when an earlier year has a READ book of it", () => {
    const books = [
      finishedIn(earthsea, "2024-11-01T12:00:00Z"),
      finishedIn(earthsea, "2025-03-01T12:00:00Z"),
      finishedIn(discworld, "2025-04-01T12:00:00Z"),
    ];

    expect(startedIn(2025, books)).toEqual(["Discworld"]);
  });

  it("places the start of a series in the year of the reader's timezone", () => {
    // 2024-12-31 late evening in New York is already 2025 in UTC
    const books = [finishedIn(earthsea, "2025-01-01T03:00:00Z")];

    expect(startedIn(2024, books, "America/New_York")).toEqual(["Earthsea"]);
  });

  it("counts a series as completed in the year its last book is read", () => {
    const books = [finishedIn(earthsea, "2024-11-01T12:00:00Z"), finishedIn(earthsea, "2025-03-01T12:00:00Z")];

    expect(completedIn(2025, books)).toEqual(["Earthsea"]);
  });

  it("places the completion of a series in the year of the reader's timezone", () => {
    // 2024-12-31 late evening in New York is already 2025 in UTC
    const books = [finishedIn(earthsea, "2024-11-01T12:00:00Z"), finishedIn(earthsea, "2025-01-01T03:00:00Z")];

    expect(completedIn(2024, books, "America/New_York")).toEqual(["Earthsea"]);
  });

  it("does not count a series as completed while one of its books is not READ", () => {
    const books = [
      finishedIn(earthsea, "2024-11-01T12:00:00Z"),
      finishedIn(earthsea, "2025-03-01T12:00:00Z"),
      unreadIn(earthsea),
    ];

    expect(completedIn(2025, books)).toEqual([]);
  });

  it("does not count a series with only one owned book as completed", () => {
    const books = [finishedIn(earthsea, "2025-03-01T12:00:00Z")];

    expect(completedIn(2025, books)).toEqual([]);
  });

  it("does not count a series as completed in a year before its last book was finished", () => {
    const books = [finishedIn(earthsea, "2025-03-01T12:00:00Z"), finishedIn(earthsea, "2026-02-01T12:00:00Z")];

    expect(completedIn(2025, books)).toEqual([]);
  });

  it("puts a series read from first to last book within the year on both lists", () => {
    const books = [finishedIn(earthsea, "2025-03-01T12:00:00Z"), finishedIn(earthsea, "2025-05-01T12:00:00Z")];

    expect(buildSeriesStat({ year: 2025, books, settings })).toEqual({
      started: ["Earthsea"],
      completed: ["Earthsea"],
    });
  });

  it("lists series in alphabetical order", () => {
    const books = [finishedIn(earthsea, "2025-03-01T12:00:00Z"), finishedIn(discworld, "2025-04-01T12:00:00Z")];

    expect(startedIn(2025, books)).toEqual(["Discworld", "Earthsea"]);
  });

  it("is absent when no series was started or completed in the year", () => {
    const books = [finishedIn(earthsea, "2024-03-01T12:00:00Z"), finishedIn(null, "2025-03-01T12:00:00Z")];

    expect(buildSeriesStat({ year: 2025, books, settings })).toBeUndefined();
  });
});

describe("buildYearInReview", () => {
  /** Enough Finished Books outside any series for the year to have a review. */
  const qualifyingBooks = makeFinishedBooks(MINIMUM_FINISHED_BOOKS);
  const seriesStatOf = (books: YearInReviewInputBook[]): SeriesStat | undefined => {
    const result = buildYearInReview(makeReviewInput({ books: [...qualifyingBooks, ...books] }));
    return result.eligible ? result.review.stats.series : undefined;
  };

  it("lets a READ book below the Reading Threshold count toward completing a series", () => {
    const books = [
      makeReviewBook({ id: 101, series: earthsea, finishedAt: new Date("2024-06-01T12:00:00Z") }),
      makeReviewBook({ id: 102, series: earthsea, pageCount: READING_THRESHOLD - 1 }),
    ];

    expect(seriesStatOf(books)?.completed).toEqual(["Earthsea"]);
  });

  it("lets a READ book below the Reading Threshold mark the year a series started", () => {
    const books = [
      makeReviewBook({ id: 101, series: earthsea, pageCount: READING_THRESHOLD - 1 }),
      makeReviewBook({ id: 102, series: earthsea, finishedAt: new Date("2026-02-01T12:00:00Z") }),
    ];

    expect(seriesStatOf(books)?.started).toEqual(["Earthsea"]);
  });

  it("does not let an unfinished Private Book block a series from completing", () => {
    const books = [
      makeReviewBook({ id: 101, series: earthsea, finishedAt: new Date("2024-06-01T12:00:00Z") }),
      makeReviewBook({ id: 102, series: earthsea }),
      makeReviewBook({ id: 103, series: earthsea, status: "TO_READ", finishedAt: null, privacyMode: "PRIVATE" }),
    ];

    expect(seriesStatOf(books)?.completed).toEqual(["Earthsea"]);
  });

  it("does not let a Private Book make an earlier year the start of a series", () => {
    const books = [
      makeReviewBook({
        id: 101,
        series: earthsea,
        finishedAt: new Date("2024-06-01T12:00:00Z"),
        privacyMode: "PRIVATE",
      }),
      makeReviewBook({ id: 102, series: earthsea }),
    ];

    expect(seriesStatOf(books)?.started).toEqual(["Earthsea"]);
  });

  it("does not count a Private Book toward the books a completed series needs", () => {
    const books = [
      makeReviewBook({
        id: 101,
        series: earthsea,
        finishedAt: new Date("2024-06-01T12:00:00Z"),
        privacyMode: "PRIVATE",
      }),
      makeReviewBook({ id: 102, series: earthsea }),
    ];

    expect(seriesStatOf(books)?.completed).toEqual([]);
  });

  it("does not start a series whose only READ book of the year is private", () => {
    const books = [makeReviewBook({ id: 101, series: earthsea, privacyMode: "PRIVATE" })];

    expect(seriesStatOf(books)).toBeUndefined();
  });
});
