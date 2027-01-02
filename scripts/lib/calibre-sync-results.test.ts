import { describe, expect, it } from "vitest";

import { abandonmentEntry } from "@/lib/reading/abandonment";

import type { CalibreBookSync } from "./calibre-sync-reader";
import { computeResults, findDeletions, newBookHistory, bookIdsToClearSeriesIndex } from "./calibre-sync-results";
import type { BookshelfBook } from "./calibre-sync-results";

function makeCalibре(overrides: Partial<CalibreBookSync> = {}): CalibreBookSync {
  return {
    calibreId: 1,
    title: "Blood Pact",
    author: "Dan Abnett",
    authors: [{ name: "Dan Abnett", sort: "Abnett, Dan" }],
    seriesName: "Gaunt's Ghosts",
    seriesIndex: 8,
    goodreadsId: null,
    isbn: null,
    publishedYear: null,
    summary: null,
    rating: null,
    steamLevel: null,
    coverPath: null,
    bookFilePath: null,
    readStatus: 0,
    readPercent: null,
    progressUpdatedAt: null,
    datestarted: null,
    dnf: false,
    isReadNext: false,
    tags: [],
    ...overrides,
  };
}

function makeBookshelf(overrides: Partial<BookshelfBook> = {}): BookshelfBook {
  return {
    id: 100,
    title: "Blood Pact",
    author: "Dan Abnett",
    status: "TO_READ",
    progress: 0,
    startedAt: null,
    finishedAt: null,
    abandonedAt: null,
    resetAt: null,
    restartedAt: null,
    series: { id: "series-1", name: "Gaunt's Ghosts" },
    seriesIndex: 8,
    isbn: null,
    calibreId: 1,
    absItemId: null,
    publishedYear: null,
    summary: null,
    rating: null,
    steamLevel: null,
    genres: [],
    readingEntries: [],
    ...overrides,
  };
}

describe("computeResults — book creation", () => {
  it("adds a Calibre book not in the bookshelf to toCreate", () => {
    const { toCreate } = computeResults([makeCalibре()], []);
    expect(toCreate).toHaveLength(1);
    expect(toCreate[0]!.title).toBe("Blood Pact");
  });

  it("does not add a matched book to toCreate", () => {
    const { toCreate } = computeResults([makeCalibре()], [makeBookshelf()]);
    expect(toCreate).toHaveLength(0);
  });
});

describe("computeResults — ISBN matching", () => {
  it("matches a book by ISBN even when the composite key would not match", () => {
    // Different Calibre ids rule out the id match, the different titles rule out the composite key.
    const calibre = makeCalibре({ calibreId: 1, isbn: "9780000000001", title: "Blood Pact (New Edition)" });
    const bookshelf = makeBookshelf({ calibreId: 2, isbn: "9780000000001", title: "Blood Pact" });
    const { toCreate } = computeResults([calibre], [bookshelf]);
    expect(toCreate).toHaveLength(0);
  });
});

describe("computeResults — books the Audiobookshelf sync created", () => {
  const fromAbs = { calibreId: null, absItemId: "li_1", series: null, seriesIndex: null };

  it("finds the book when Audiobookshelf has no series for it", () => {
    const { toCreate, metadataUpdates } = computeResults([makeCalibре({ calibreId: 7 })], [makeBookshelf(fromAbs)]);
    expect([toCreate, metadataUpdates.map((u) => u.newCalibreId)]).toEqual([[], [7]]);
  });

  it("gives the book to only one of two Calibre books that could be it", () => {
    const calibreBooks = ["Dawn", "Dusk"].map((name, i) =>
      makeCalibре({ calibreId: i + 1, title: `Blood Pact: ${name}`, seriesIndex: i + 1 }),
    );
    expect(computeResults(calibreBooks, [makeBookshelf(fromAbs)]).toCreate).toHaveLength(1);
  });

  it("creates a Calibre book whose title only resembles that of a book with a Calibre id", () => {
    const calibreBooks = [makeCalibре({ calibreId: 7 }), makeCalibре({ calibreId: 8, title: "Blood Pact: A Novel" })];
    const bookshelf = makeBookshelf({ ...fromAbs, calibreId: 7 });
    expect(computeResults(calibreBooks, [bookshelf]).toCreate.map((c) => c.calibreId)).toEqual([8]);
  });
});

describe("computeResults — Calibre id matching", () => {
  it("matches a book by Calibre id after its title and series change in Calibre", () => {
    const calibre = makeCalibре({ calibreId: 608, title: "Blood Pact Renamed", seriesName: null, seriesIndex: null });
    const bookshelf = makeBookshelf({ calibreId: 608 });
    const { toCreate, notInCalibre } = computeResults([calibre], [bookshelf]);
    expect(toCreate).toHaveLength(0);
    expect(notInCalibre).toHaveLength(0);
  });

  it("records the Calibre id on a row matched by composite key that has none", () => {
    const calibre = makeCalibре({ calibreId: 608 });
    const bookshelf = makeBookshelf({ calibreId: null });
    const { metadataUpdates } = computeResults([calibre], [bookshelf]);
    expect(metadataUpdates).toHaveLength(1);
    expect(metadataUpdates[0]!.newCalibreId).toBe(608);
  });

  it("replaces a stored Calibre id that no longer exists in Calibre", () => {
    const calibre = makeCalibре({ calibreId: 700 });
    const bookshelf = makeBookshelf({ calibreId: 608 });
    const { metadataUpdates } = computeResults([calibre], [bookshelf]);
    expect(metadataUpdates[0]!.newCalibreId).toBe(700);
  });

  it("keeps a stored Calibre id that still exists when a second Calibre copy matches the same row", () => {
    const original = makeCalibре({ calibreId: 608 });
    const copy = makeCalibре({ calibreId: 700 });
    const bookshelf = makeBookshelf({ calibreId: 608 });
    const { metadataUpdates } = computeResults([original, copy], [bookshelf]);
    expect(metadataUpdates.filter((u) => u.newCalibreId !== null)).toHaveLength(0);
  });
});

describe("computeResults — status updates", () => {
  it("produces a bookUpdate when Calibre status is higher priority than bookshelf", () => {
    const calibre = makeCalibре({ readStatus: 2 }); // READING > TO_READ
    const bookshelf = makeBookshelf({ status: "TO_READ" });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates).toHaveLength(1);
    expect(bookUpdates[0]!.newStatus).toBe("READING");
  });

  it("does not produce a bookUpdate when Calibre status is lower priority", () => {
    const calibre = makeCalibре({ readStatus: 0, readPercent: null }); // TO_READ
    // finishedAt must be set — otherwise the sync backfills it for READ books
    const bookshelf = makeBookshelf({ status: "READ", finishedAt: new Date("2023-01-01") });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates).toHaveLength(0);
  });

  it("sets newFinishedAt when a book transitions to READ and had no finishedAt", () => {
    const calibre = makeCalibре({ readStatus: 1 }); // READ
    const bookshelf = makeBookshelf({ status: "READING", finishedAt: null });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates[0]!.newFinishedAt).toBeInstanceOf(Date);
  });

  it("sets newStartedAt when Calibre has datestarted and bookshelf does not", () => {
    const started = new Date("2024-01-15");
    const calibre = makeCalibре({ readStatus: 2, datestarted: started });
    const bookshelf = makeBookshelf({ status: "TO_READ", startedAt: null });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates[0]!.newStartedAt).toEqual(started);
  });
});

describe("computeResults — progress updates", () => {
  it("adds to progressUpdates when Calibre readPercent exceeds bookshelf progress", () => {
    const calibre = makeCalibре({ readPercent: 60 });
    const bookshelf = makeBookshelf({ progress: 50 });
    const { progressUpdates } = computeResults([calibre], [bookshelf]);
    expect(progressUpdates).toHaveLength(1);
    expect(progressUpdates[0]!.newProgress).toBe(60);
  });

  it("adds to progressSkips when Calibre readPercent is present but not greater", () => {
    const calibre = makeCalibре({ readPercent: 40 });
    const bookshelf = makeBookshelf({ progress: 50 });
    const { progressSkips, progressUpdates } = computeResults([calibre], [bookshelf]);
    expect(progressSkips).toHaveLength(1);
    expect(progressUpdates).toHaveLength(0);
  });

  it("does not skip when readPercent is null", () => {
    const calibre = makeCalibре({ readPercent: null });
    const bookshelf = makeBookshelf({ progress: 50 });
    const { progressSkips, progressUpdates } = computeResults([calibre], [bookshelf]);
    expect(progressSkips).toHaveLength(0);
    expect(progressUpdates).toHaveLength(0);
  });
});

describe("computeResults — metadata updates", () => {
  it("adds to metadataUpdates when title has changed in Calibre", () => {
    // The shared Calibre id (both fixtures default to 1) matches the books despite the different titles
    const calibre = makeCalibре({ isbn: "9780000000001", title: "Blood Pact: Updated Edition" });
    const bookshelf = makeBookshelf({ isbn: "9780000000001", title: "Blood Pact" });
    const { metadataUpdates } = computeResults([calibre], [bookshelf]);
    expect(metadataUpdates).toHaveLength(1);
    expect(metadataUpdates[0]!.newTitle).toBe("Blood Pact: Updated Edition");
  });

  it("adds to metadataUpdates when ISBN is present in Calibre but missing in bookshelf", () => {
    const calibre = makeCalibре({ isbn: "9780000000001" });
    const bookshelf = makeBookshelf({ isbn: null });
    const { metadataUpdates } = computeResults([calibre], [bookshelf]);
    expect(metadataUpdates).toHaveLength(1);
    expect(metadataUpdates[0]!.newIsbn).toBe("9780000000001");
  });

  it("does not add to metadataUpdates when bookshelf already has the ISBN", () => {
    const calibre = makeCalibре({ isbn: "9780000000001" });
    const bookshelf = makeBookshelf({ isbn: "9780000000001" });
    const { metadataUpdates } = computeResults([calibre], [bookshelf]);
    expect(metadataUpdates).toHaveLength(0);
  });

  it("adds to metadataUpdates when summary differs", () => {
    const calibre = makeCalibре({ summary: "New summary." });
    const bookshelf = makeBookshelf({ summary: "Old summary." });
    const { metadataUpdates } = computeResults([calibre], [bookshelf]);
    expect(metadataUpdates[0]!.newSummary).toBe("New summary.");
  });

  it("does not produce a metadataUpdate when nothing has changed", () => {
    const { metadataUpdates } = computeResults([makeCalibре()], [makeBookshelf()]);
    expect(metadataUpdates).toHaveLength(0);
  });

  it("adds to metadataUpdates when Calibre assigns a series to a previously seriesless book", () => {
    // Matches by the shared Calibre id; the composite key would not match (real-world root cause: a book
    // created before Calibre had series metadata for it — see docs/kb/bookshelf.md's 2026-08-26 entry).
    const calibre = makeCalibре({ isbn: "9780000000001", seriesName: "Gaunt's Ghosts", seriesIndex: 8 });
    const bookshelf = makeBookshelf({ isbn: "9780000000001", series: null, seriesIndex: null });
    const { metadataUpdates } = computeResults([calibre], [bookshelf]);
    expect(metadataUpdates).toHaveLength(1);
    expect(metadataUpdates[0]!.newSeries).toEqual({ name: "Gaunt's Ghosts", index: 8 });
  });

  it("adds to metadataUpdates when only the series index has changed", () => {
    // The shared Calibre id matches the books despite the differing composite key (series index is part
    // of that key) — same reasoning as the title test above.
    const calibre = makeCalibре({ isbn: "9780000000001", seriesName: "Gaunt's Ghosts", seriesIndex: 9 });
    const bookshelf = makeBookshelf({
      isbn: "9780000000001",
      series: { id: "series-1", name: "Gaunt's Ghosts" },
      seriesIndex: 8,
    });
    const { metadataUpdates } = computeResults([calibre], [bookshelf]);
    expect(metadataUpdates).toHaveLength(1);
    expect(metadataUpdates[0]!.newSeries).toEqual({ name: "Gaunt's Ghosts", index: 9 });
  });

  it("adds to metadataUpdates when Calibre no longer reports a series", () => {
    const calibre = makeCalibре({ isbn: "9780000000001", seriesName: null, seriesIndex: null });
    const bookshelf = makeBookshelf({
      isbn: "9780000000001",
      series: { id: "series-1", name: "Gaunt's Ghosts" },
      seriesIndex: 8,
    });
    const { metadataUpdates } = computeResults([calibre], [bookshelf]);
    expect(metadataUpdates).toHaveLength(1);
    expect(metadataUpdates[0]!.newSeries).toEqual({ name: null, index: null });
  });

  it("does not add to metadataUpdates when series name and index already match", () => {
    const { metadataUpdates } = computeResults([makeCalibре()], [makeBookshelf()]);
    expect(metadataUpdates.every((u) => u.newSeries === null)).toBe(true);
  });

  it("replaces a Steam Level that differs from Calibre's", () => {
    const { metadataUpdates } = computeResults([makeCalibре({ steamLevel: 4 })], [makeBookshelf({ steamLevel: 2 })]);
    expect(metadataUpdates.map((u) => u.newSteamLevel)).toEqual([{ level: 4 }]);
  });

  it("clears a Steam Level that Calibre no longer has", () => {
    const { metadataUpdates } = computeResults([makeCalibре({ steamLevel: null })], [makeBookshelf({ steamLevel: 2 })]);
    expect(metadataUpdates.map((u) => u.newSteamLevel)).toEqual([{ level: null }]);
  });

  it("leaves a book alone when its Steam Level matches Calibre's", () => {
    const { metadataUpdates } = computeResults([makeCalibре({ steamLevel: 4 })], [makeBookshelf({ steamLevel: 4 })]);
    expect(metadataUpdates).toEqual([]);
  });
});

describe("computeResults — notInCalibre", () => {
  it("adds bookshelf books with no matching Calibre book to notInCalibre", () => {
    const bookshelf = makeBookshelf({ title: "Orphan Book" });
    const { notInCalibre } = computeResults([], [bookshelf]);
    expect(notInCalibre).toHaveLength(1);
    expect(notInCalibre[0]!.title).toBe("Orphan Book");
  });

  it("does not include matched books in notInCalibre", () => {
    const { notInCalibre } = computeResults([makeCalibре()], [makeBookshelf()]);
    expect(notInCalibre).toHaveLength(0);
  });
});

describe("computeResults — rating updates", () => {
  it("produces a ratingUpdate when Calibre has a rating and bookshelf has none", () => {
    const calibre = makeCalibре({ rating: 8 }); // 4★ in Calibre
    const bookshelf = makeBookshelf({ rating: null });
    const { ratingUpdates } = computeResults([calibre], [bookshelf]);
    expect(ratingUpdates).toHaveLength(1);
    expect(ratingUpdates[0]!.newRating).toBe(4);
  });

  it("does not produce a ratingUpdate when bookshelf already has a rating, even if it differs from Calibre", () => {
    const calibre = makeCalibре({ rating: 10 }); // 5★
    const bookshelf = makeBookshelf({ rating: 3 });
    const { ratingUpdates } = computeResults([calibre], [bookshelf]);
    expect(ratingUpdates).toHaveLength(0);
  });

  it("does not produce a ratingUpdate when Calibre and bookshelf ratings are the same", () => {
    const calibre = makeCalibре({ rating: 8 }); // 4★
    const bookshelf = makeBookshelf({ rating: 4 });
    const { ratingUpdates } = computeResults([calibre], [bookshelf]);
    expect(ratingUpdates).toHaveLength(0);
  });

  it("does not produce a ratingUpdate when Calibre has no rating", () => {
    const calibre = makeCalibре({ rating: null });
    const bookshelf = makeBookshelf({ rating: 5 });
    const { ratingUpdates } = computeResults([calibre], [bookshelf]);
    expect(ratingUpdates).toHaveLength(0);
  });
});

describe("computeResults — DNF resume gating", () => {
  // Regression test for the 13th Legion incident: CWA's book_read_link.read_status
  // had been sitting at "Read" since long before the book was DNFed in Bookshelf.
  // Without the timestamp gate, that stale signal silently cleared the DNF.
  it("clears DNF when Calibre's progress signal is newer than the DNF decision", () => {
    const calibre = makeCalibре({
      readStatus: 1,
      progressUpdatedAt: new Date("2026-07-06T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "DNF", abandonedAt: new Date("2026-06-01T00:00:00Z") });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates[0]!.newStatus).toBe("READ");
  });

  it("does not clear DNF when the book has no Abandonment entry", () => {
    const calibre = makeCalibре({
      readStatus: 1,
      progressUpdatedAt: new Date("2026-07-06T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "DNF", abandonedAt: null });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates).toHaveLength(0);
  });
});

describe("computeResults — reset-below resume gating", () => {
  // Regression coverage for the "Discount Dan" bug: a book reset to TO_READ by
  // mark-abandoned-books.ts's --reset-below branch has its bookshelf progress
  // wiped, but Calibre/CWA itself still reports whatever progress it always
  // had. That stale signal must not silently promote the book straight back
  // to READING/READ on the very next sync.
  it("promotes a reset TO_READ book to READING when Calibre's progress signal is newer than the reset", () => {
    const calibre = makeCalibре({
      readStatus: 2,
      readPercent: 3,
      progressUpdatedAt: new Date("2026-07-06T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "TO_READ", resetAt: new Date("2026-06-01T00:00:00Z") });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates[0]!.newStatus).toBe("READING");
  });

  it("does not promote a reset TO_READ book when Calibre's progress signal predates the reset", () => {
    const calibre = makeCalibре({
      readStatus: 2,
      readPercent: 3,
      progressUpdatedAt: new Date("2026-05-17T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "TO_READ", resetAt: new Date("2026-06-01T00:00:00Z") });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates).toHaveLength(0);
  });

  it("promotes an unreset TO_READ book to READING regardless of Calibre's progress timestamp", () => {
    const calibre = makeCalibре({
      readStatus: 2,
      readPercent: 3,
      progressUpdatedAt: new Date("2026-05-17T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "TO_READ", resetAt: null });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates[0]!.newStatus).toBe("READING");
  });

  // The progress half of the same bug, found live on 2026-08-31: the status
  // gate above held "Misery" and "Player Manager" at TO_READ correctly, but
  // shouldLogProgress ignored resetAt, so the identical stale CWA row
  // was replayed as a fresh ReadingProgress entry against the wiped 0%.
  it("does not log progress on a reset book from a Calibre signal predating the reset", () => {
    const calibre = makeCalibре({
      readStatus: 2,
      readPercent: 1.02,
      progressUpdatedAt: new Date("2026-08-22T12:26:49Z"),
    });
    const bookshelf = makeBookshelf({
      status: "TO_READ",
      progress: 0,
      resetAt: new Date("2026-08-30T09:33:12Z"),
    });
    const { progressUpdates } = computeResults([calibre], [bookshelf]);
    expect(progressUpdates).toHaveLength(0);
  });

  it("logs progress on a reset book once Calibre's signal is newer than the reset", () => {
    const calibre = makeCalibре({
      readStatus: 2,
      readPercent: 4,
      progressUpdatedAt: new Date("2026-09-02T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({
      status: "TO_READ",
      progress: 0,
      resetAt: new Date("2026-08-30T09:33:12Z"),
    });
    const { progressUpdates } = computeResults([calibre], [bookshelf]);
    expect(progressUpdates[0]!.newProgress).toBe(4);
  });
});

// A Restart brings Bookshelf's progress back to 0, but CWA keeps the old
// KOReader position until the book is opened again (ADR 0006).
describe("computeResults — Restart boundary", () => {
  const restartedAt = new Date("2026-08-30T00:00:00Z");

  it("logs progress on a restarted book once Calibre's signal is newer than the Restart", () => {
    const calibre = makeCalibре({
      readStatus: 2,
      readPercent: 4,
      progressUpdatedAt: new Date("2026-09-02T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "READING", progress: 0, restartedAt });
    const { progressUpdates } = computeResults([calibre], [bookshelf]);
    expect(progressUpdates[0]!.newProgress).toBe(4);
  });
});

describe("computeResults — progress drop on a READ book", () => {
  it("ignores a progress drop on a READ book", () => {
    const calibre = makeCalibре({ readStatus: 2, readPercent: 5, progressUpdatedAt: new Date("2026-07-01") });
    const bookshelf = makeBookshelf({ status: "READ", progress: 100, finishedAt: new Date("2026-06-01") });
    const results = computeResults([calibre], [bookshelf]);
    expect(results).toEqual({
      toCreate: [],
      bookUpdates: [],
      progressUpdates: [],
      progressSkips: [],
      metadataUpdates: [],
      ratingUpdates: [],
      genreUpdates: [],
      notInCalibre: [],
    });
  });
});

describe("computeResults — genre updates", () => {
  it("replaces a matched book's Genres with the canonical genres of its Calibre tags", () => {
    const calibre = makeCalibре({ tags: ["fantasy", "Uncategorized", "Horror"] });
    const bookshelf = makeBookshelf({ genres: ["Romance"] });
    const { genreUpdates } = computeResults([calibre], [bookshelf]);
    expect(genreUpdates).toEqual([
      { calibreBook: calibre, bookshelfBook: bookshelf, newGenres: ["Fantasy", "Horror"] },
    ]);
  });

  it("leaves a matched book alone when it already has exactly its tags' Genres, in any order", () => {
    const calibre = makeCalibре({ tags: ["Horror", "Fantasy"] });
    const bookshelf = makeBookshelf({ genres: ["Horror", "Fantasy"] });
    const { genreUpdates } = computeResults([calibre], [bookshelf]);
    expect(genreUpdates).toEqual([]);
  });

  it("removes every Genre from a matched book whose tags no longer include a canonical genre", () => {
    const calibre = makeCalibре({ tags: ["Uncategorized"] });
    const bookshelf = makeBookshelf({ genres: ["Horror"] });
    const { genreUpdates } = computeResults([calibre], [bookshelf]);
    expect(genreUpdates[0]!.newGenres).toEqual([]);
  });
});

describe("computeResults — abandonments", () => {
  it("records an abandonment when Calibre marks a Reading book DNF", () => {
    const calibre = makeCalibре({ dnf: true });
    const bookshelf = makeBookshelf({ status: "READING", progress: 40 });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates[0]!.recordAbandonment).toBe(true);
  });

  it("records no new abandonment for a book that is already DNF", () => {
    const calibre = makeCalibре({ dnf: true, datestarted: new Date("2026-05-01T00:00:00Z") });
    const bookshelf = makeBookshelf({ status: "DNF", progress: 40, abandonedAt: new Date("2026-06-01T00:00:00Z") });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates[0]!.recordAbandonment).toBe(false);
  });

  // Bookshelf owns DNF once a book has an Abandonment entry (ADR 0006): Calibre's flag can't abandon it again.
  it("leaves the status of a once-abandoned book alone when Calibre still flags it DNF", () => {
    const calibre = makeCalibре({ dnf: true, progressUpdatedAt: new Date("2026-07-06T00:00:00Z") });
    const bookshelf = makeBookshelf({ status: "READING", progress: 40, abandonedAt: new Date("2026-06-01T00:00:00Z") });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates).toEqual([]);
  });

  it("records an abandonment for a book with no Abandonment entry when Calibre flags it DNF", () => {
    const calibre = makeCalibре({ dnf: true });
    const bookshelf = makeBookshelf({ status: "READING", progress: 40, abandonedAt: null });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates[0]!.newStatus).toBe("DNF");
  });

  it("records one abandonment for a book Calibre marks DNF while logging higher progress", () => {
    const calibre = makeCalibре({ dnf: true, readStatus: 2, readPercent: 55 });
    const bookshelf = makeBookshelf({ status: "READING", progress: 40 });
    const { bookUpdates, progressUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates.filter((update) => update.recordAbandonment)).toHaveLength(1);
    expect(progressUpdates.map((update) => update.newProgress)).toEqual([55]);
  });

  it("records no abandonment when the sync resumes a DNF book", () => {
    const calibre = makeCalibре({
      readStatus: 2,
      readPercent: 60,
      progressUpdatedAt: new Date("2026-07-06T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "DNF", progress: 40, abandonedAt: new Date("2026-06-01T00:00:00Z") });
    const { bookUpdates } = computeResults([calibre], [bookshelf]);
    expect(bookUpdates[0]!.recordAbandonment).toBe(false);
  });
});

describe("bookIdsToClearSeriesIndex", () => {
  it("clears the number of every book whose series number changes", () => {
    const calibre = [
      makeCalibре({ calibreId: 2, title: "Second Tide", seriesName: "Saltmarch", seriesIndex: 1 }),
      makeCalibре({ calibreId: 3, title: "Third Tide", seriesName: "Saltmarch", seriesIndex: 2 }),
    ];
    const bookshelf = [
      makeBookshelf({
        id: 102,
        calibreId: 2,
        title: "Second Tide",
        series: { id: "s", name: "Saltmarch" },
        seriesIndex: 2,
      }),
      makeBookshelf({
        id: 103,
        calibreId: 3,
        title: "Third Tide",
        series: { id: "s", name: "Saltmarch" },
        seriesIndex: 3,
      }),
    ];
    const { metadataUpdates } = computeResults(calibre, bookshelf);
    expect(bookIdsToClearSeriesIndex(metadataUpdates)).toEqual([102, 103]);
  });

  it("clears the number of a book that moves to another series at the same number", () => {
    const calibre = [makeCalibре({ calibreId: 2, title: "Second Tide", seriesName: "Ironreach", seriesIndex: 2 })];
    const bookshelf = [
      makeBookshelf({
        id: 102,
        calibreId: 2,
        title: "Second Tide",
        series: { id: "s", name: "Saltmarch" },
        seriesIndex: 2,
      }),
    ];
    const { metadataUpdates } = computeResults(calibre, bookshelf);
    expect(bookIdsToClearSeriesIndex(metadataUpdates)).toEqual([102]);
  });

  it("keeps the number of a book whose other metadata changes but whose series number does not", () => {
    const calibre = [
      makeCalibре({ calibreId: 2, title: "Second Tide (Revised)", seriesName: "Saltmarch", seriesIndex: 2 }),
    ];
    const bookshelf = [
      makeBookshelf({
        id: 102,
        calibreId: 2,
        title: "Second Tide",
        series: { id: "s", name: "Saltmarch" },
        seriesIndex: 2,
      }),
    ];
    const { metadataUpdates } = computeResults(calibre, bookshelf);
    expect(metadataUpdates).toHaveLength(1);
    expect(bookIdsToClearSeriesIndex(metadataUpdates)).toEqual([]);
  });
});

describe("findDeletions", () => {
  // Calibre still holds book 1; book 7 is gone from it.
  const calibreIds = new Set([1]);
  const orphan = (overrides: Partial<BookshelfBook> = {}): BookshelfBook =>
    makeBookshelf({ title: "Lantern Road", calibreId: 7, ...overrides });

  const deletableTitles = (books: BookshelfBook[]): string[] =>
    findDeletions(books, calibreIds)!.deletable.map((b) => b.title);
  const blockedTitles = (books: BookshelfBook[]): string[] =>
    findDeletions(books, calibreIds)!.blocked.map((b) => b.title);

  it("marks an unread book whose Calibre id is gone from Calibre as deletable", () => {
    expect(deletableTitles([orphan()])).toEqual(["Lantern Road"]);
  });

  it("never lists a book without a Calibre id", () => {
    expect(findDeletions([orphan({ calibreId: null })], calibreIds)).toEqual({ deletable: [], blocked: [] });
  });

  it("never lists a book whose Calibre id Calibre still holds", () => {
    expect(findDeletions([orphan({ calibreId: 1 })], calibreIds)).toEqual({ deletable: [], blocked: [] });
  });

  it("deletes nothing when Calibre returned no books", () => {
    expect(findDeletions([orphan()], new Set())).toBeNull();
  });

  it("marks an unread Read Next book as deletable", () => {
    expect(deletableTitles([orphan({ status: "READ_NEXT" })])).toEqual(["Lantern Road"]);
  });

  it("marks a DNF book whose only entry is an Abandonment at no progress as deletable", () => {
    const book = orphan({ status: "DNF", readingEntries: [{ kind: "ABANDONMENT", progress: 0 }] });
    expect(deletableTitles([book])).toEqual(["Lantern Road"]);
  });

  it("ignores a To Read reset when deciding whether a book was read", () => {
    expect(deletableTitles([orphan({ resetAt: new Date("2026-01-01") })])).toEqual(["Lantern Road"]);
  });

  it("blocks a book being read", () => {
    expect(blockedTitles([orphan({ status: "READING" })])).toEqual(["Lantern Road"]);
  });

  it("blocks a book marked read", () => {
    expect(blockedTitles([orphan({ status: "READ" })])).toEqual(["Lantern Road"]);
  });

  it("blocks a book with progress", () => {
    expect(blockedTitles([orphan({ progress: 12 })])).toEqual(["Lantern Road"]);
  });

  it("blocks a rated book", () => {
    expect(blockedTitles([orphan({ rating: 3 })])).toEqual(["Lantern Road"]);
  });

  it("blocks a book with a start date", () => {
    expect(blockedTitles([orphan({ startedAt: new Date("2026-01-01") })])).toEqual(["Lantern Road"]);
  });

  it("blocks a book with a finish date", () => {
    expect(blockedTitles([orphan({ finishedAt: new Date("2026-01-01") })])).toEqual(["Lantern Road"]);
  });

  it("blocks a book with a logged progress entry", () => {
    expect(blockedTitles([orphan({ readingEntries: [{ kind: "PROGRESS", progress: 0 }] })])).toEqual(["Lantern Road"]);
  });

  it("blocks a book with a Restart entry", () => {
    expect(blockedTitles([orphan({ readingEntries: [{ kind: "RESTART", progress: 0 }] })])).toEqual(["Lantern Road"]);
  });

  it("blocks a book abandoned partway through", () => {
    const book = orphan({ status: "DNF", readingEntries: [{ kind: "ABANDONMENT", progress: 30 }] });
    expect(blockedTitles([book])).toEqual(["Lantern Road"]);
  });
});

describe("newBookHistory", () => {
  const syncedAt = new Date("2026-12-16T03:00:00Z");
  const newBook = { id: 100, userId: "user-1", status: "READING" as const, progress: 40 };

  it("logs the progress a new book is imported with, dated to the sync run", () => {
    expect(newBookHistory(newBook, syncedAt)).toEqual([
      { bookId: 100, userId: "user-1", progress: 40, createdAt: syncedAt },
    ]);
  });

  it("logs nothing for a new book imported without progress", () => {
    expect(newBookHistory({ ...newBook, status: "TO_READ", progress: 0 }, syncedAt)).toEqual([]);
  });

  it("records an Abandonment dated to the sync run for a new book Calibre marks DNF", () => {
    const history = newBookHistory({ ...newBook, status: "DNF", progress: 0 }, syncedAt);
    expect(history).toEqual([abandonmentEntry({ id: 100, userId: "user-1", progress: 0 }, syncedAt)]);
  });

  it("records the abandonment of a new DNF book after its imported progress", () => {
    const history = newBookHistory({ ...newBook, status: "DNF" }, syncedAt);
    expect(history.map((entry) => entry.kind ?? "PROGRESS")).toEqual(["PROGRESS", "ABANDONMENT"]);
  });
});
