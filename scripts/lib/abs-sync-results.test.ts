import { describe, expect, it } from "vitest";

import type { AbsBookSync } from "./abs-sync-reader";
import { computeAbsResults } from "./abs-sync-results";
import type { BookshelfBookForAbs } from "./abs-sync-results";

function makeAbs(overrides: Partial<AbsBookSync> = {}): AbsBookSync {
  return {
    kind: "audiobook",
    absLibraryItemId: "li_1",
    title: "Blood Pact",
    author: "Dan Abnett",
    isbn: null,
    progressPercent: 0,
    isFinished: false,
    startedAt: null,
    finishedAt: null,
    progressUpdatedAt: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

function makeBookshelf(overrides: Partial<BookshelfBookForAbs> = {}): BookshelfBookForAbs {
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
    absProgress: null,
    isbn: null,
    absItemId: null,
    ...overrides,
  };
}

describe("computeAbsResults — matching", () => {
  it("matches a book by its stored ABS item when nothing else agrees", () => {
    const bookshelf = makeBookshelf({ absItemId: "li_1", title: "Renamed" });
    expect(computeAbsResults([makeAbs()], [bookshelf]).notInBookshelf).toHaveLength(0);
  });

  it("reports an ABS item with no bookshelf match under notInBookshelf", () => {
    const { notInBookshelf } = computeAbsResults([makeAbs()], []);
    expect(notInBookshelf).toHaveLength(1);
  });

  it("matches by ISBN even when titles differ", () => {
    const abs = makeAbs({ isbn: "9780000000001", title: "Blood Pact (Unabridged)" });
    const bookshelf = makeBookshelf({ isbn: "9780000000001", title: "Blood Pact" });
    const { notInBookshelf } = computeAbsResults([abs], [bookshelf]);
    expect(notInBookshelf).toHaveLength(0);
  });

  it("falls back to title/author matching when ISBN is absent", () => {
    const { notInBookshelf, progressSkips, progressUpdates } = computeAbsResults([makeAbs()], [makeBookshelf()]);
    expect(notInBookshelf).toHaveLength(0);
    expect(progressSkips).toHaveLength(0);
    expect(progressUpdates).toHaveLength(0);
  });

  it("doesn't match when both sides have a subtitle and the wording differs", () => {
    // Two books of a series can share the main title, so such a pair is matched by hand: by giving both one title.
    const abs = makeAbs({ title: "Saltmarch: Dawn" });
    const bookshelf = makeBookshelf({ title: "Saltmarch: Dusk" });
    expect(computeAbsResults([abs], [bookshelf]).notInBookshelf).toHaveLength(1);
  });

  it("matches an ebook to the book its audiobook is linked to when only one title has a subtitle", () => {
    const ebook = makeAbs({ kind: "ebook", title: "Blood Pact: A Novel" });
    const bookshelf = makeBookshelf({ absItemId: "li_audio" });
    expect(computeAbsResults([ebook], [bookshelf]).notInBookshelf).toHaveLength(0);
  });

  it("doesn't match an audiobook to a book linked to another one when only one title has a subtitle", () => {
    const abs = makeAbs({ title: "Blood Pact: The Return" });
    const bookshelf = makeBookshelf({ absItemId: "li_audio" });
    expect(computeAbsResults([abs], [bookshelf]).notInBookshelf).toHaveLength(1);
  });

  it("matches when the bookshelf title has a subtitle ABS's title omits", () => {
    // Regression: ABS/Audible and hand-entered ebook titles frequently
    // disagree on whether to include a subtitle.
    const abs = makeAbs({ title: "Hoops & Heartstrings", author: "Eliza Lentzski" });
    const bookshelf = makeBookshelf({
      title: "Hoops & Heartstrings: A Rivals-to-Lovers Sapphic Romance",
      author: "Eliza Lentzski",
    });
    const { notInBookshelf } = computeAbsResults([abs], [bookshelf]);
    expect(notInBookshelf).toHaveLength(0);
  });
});

describe("computeAbsResults — progress", () => {
  it("logs progress when ABS percent exceeds bookshelf progress", () => {
    const abs = makeAbs({ progressPercent: 60 });
    const bookshelf = makeBookshelf({ progress: 40 });
    const { progressUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(progressUpdates).toHaveLength(1);
    expect(progressUpdates[0]!.newProgress).toBe(60);
  });

  it("skips logging when ABS percent is not higher than bookshelf progress", () => {
    const abs = makeAbs({ progressPercent: 30 });
    const bookshelf = makeBookshelf({ progress: 50 });
    const { progressUpdates, progressSkips } = computeAbsResults([abs], [bookshelf]);
    expect(progressUpdates).toHaveLength(0);
    expect(progressSkips).toHaveLength(1);
  });

  it("does not skip-log when ABS progress is 0", () => {
    const abs = makeAbs({ progressPercent: 0 });
    const bookshelf = makeBookshelf({ progress: 0 });
    const { progressSkips } = computeAbsResults([abs], [bookshelf]);
    expect(progressSkips).toHaveLength(0);
  });
});

describe("computeAbsResults — status", () => {
  it("upgrades TO_READ to READING when ABS reports partial progress", () => {
    const abs = makeAbs({ progressPercent: 25 });
    const bookshelf = makeBookshelf({ status: "TO_READ" });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates).toHaveLength(1);
    expect(statusUpdates[0]!.newStatus).toBe("READING");
  });

  it("upgrades a finished book to READ", () => {
    const abs = makeAbs({ isFinished: true, progressPercent: 100 });
    const bookshelf = makeBookshelf({ status: "READING" });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates[0]!.newStatus).toBe("READ");
  });

  it("uses ABS's finishedAt timestamp for the READ upgrade when available", () => {
    const finishedAt = new Date("2026-01-01T00:00:00Z");
    const abs = makeAbs({ isFinished: true, progressPercent: 100, finishedAt });
    const bookshelf = makeBookshelf({ status: "READING" });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates[0]!.newFinishedAt).toEqual(finishedAt);
  });

  it("does not downgrade an existing READ status", () => {
    const abs = makeAbs({ progressPercent: 40 });
    const bookshelf = makeBookshelf({
      status: "READ",
      progress: 100,
      finishedAt: new Date("2025-01-01T00:00:00Z"),
    });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates).toHaveLength(0);
  });

  it("backfills a missing finishedAt on an already-READ book without changing status", () => {
    const abs = makeAbs({ progressPercent: 40 });
    const bookshelf = makeBookshelf({ status: "READ", progress: 100, finishedAt: null });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates).toHaveLength(1);
    expect(statusUpdates[0]!.newStatus).toBeNull();
    expect(statusUpdates[0]!.newFinishedAt).not.toBeNull();
  });

  it("does not touch startedAt when bookshelf already has one", () => {
    const existingStart = new Date("2025-06-01T00:00:00Z");
    const abs = makeAbs({ progressPercent: 10, startedAt: new Date("2026-01-01T00:00:00Z") });
    const bookshelf = makeBookshelf({ status: "TO_READ", startedAt: existingStart });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates[0]!.newStartedAt).toBeNull();
  });
});

describe("computeAbsResults — DNF resume gating", () => {
  // ABS has no DNF concept of its own, so a DNF book can only ever be cleared
  // via this timestamp check — there's no equivalent of Calibre's checkbox to
  // keep ABS's own state in sync.
  it("clears DNF when ABS progress is newer than the DNF decision", () => {
    const abs = makeAbs({
      progressPercent: 40,
      progressUpdatedAt: new Date("2026-07-01T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "DNF", abandonedAt: new Date("2026-06-01T00:00:00Z") });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates[0]!.newStatus).toBe("READING");
  });

  it("does not clear DNF when the book has no Abandonment entry", () => {
    const abs = makeAbs({
      progressPercent: 40,
      progressUpdatedAt: new Date("2026-07-01T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "DNF", abandonedAt: null });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates).toHaveLength(0);
  });

  // Regression test for Space for More (2026-09-29): an ABS client re-saved the
  // unchanged 62% position after the DNF, bumping lastUpdate with no listening.
  it("does not clear DNF when ABS's newer timestamp carries no more progress than Bookshelf has", () => {
    const abs = makeAbs({
      progressPercent: 62,
      progressUpdatedAt: new Date("2026-07-01T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "DNF", progress: 62, abandonedAt: new Date("2026-06-01T00:00:00Z") });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates).toHaveLength(0);
  });
});

describe("computeAbsResults — reset-below resume gating", () => {
  // Regression coverage for the "Discount Dan" bug: a book reset to TO_READ by
  // mark-abandoned-books.ts's --reset-below branch has its bookshelf progress
  // wiped, but ABS itself still reports whatever progress it always had. That
  // stale ABS signal must not silently promote the book straight back to
  // READING on the very next sync.
  it("promotes a reset TO_READ book to READING when ABS progress is newer than the reset", () => {
    const abs = makeAbs({
      progressPercent: 3,
      progressUpdatedAt: new Date("2026-07-01T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "TO_READ", resetAt: new Date("2026-06-01T00:00:00Z") });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates[0]!.newStatus).toBe("READING");
  });

  it("does not promote a reset TO_READ book when ABS's progress timestamp predates the reset", () => {
    const abs = makeAbs({
      progressPercent: 3,
      progressUpdatedAt: new Date("2026-05-01T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "TO_READ", resetAt: new Date("2026-06-01T00:00:00Z") });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates).toHaveLength(0);
  });

  it("promotes an unreset TO_READ book to READING regardless of ABS's progress timestamp", () => {
    const abs = makeAbs({
      progressPercent: 3,
      progressUpdatedAt: new Date("2026-05-01T00:00:00Z"),
    });
    const bookshelf = makeBookshelf({ status: "TO_READ", resetAt: null });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates[0]!.newStatus).toBe("READING");
  });
});

// A Restart brings Bookshelf's progress back to 0, but ABS keeps the old
// position until the book is played again (ADR 0006).
describe("computeAbsResults — Restart boundary", () => {
  const restartedAt = new Date("2026-08-30T00:00:00Z");

  it("does not log progress on a restarted book from an ABS position predating the Restart", () => {
    const abs = makeAbs({ progressPercent: 60, progressUpdatedAt: new Date("2026-08-20T00:00:00Z") });
    const bookshelf = makeBookshelf({ status: "READING", progress: 0, restartedAt });
    const { progressUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(progressUpdates).toHaveLength(0);
  });

  it("logs progress on a restarted book once ABS's position is newer than the Restart", () => {
    const abs = makeAbs({ progressPercent: 4, progressUpdatedAt: new Date("2026-09-02T00:00:00Z") });
    const bookshelf = makeBookshelf({ status: "READING", progress: 0, restartedAt });
    const { progressUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(progressUpdates[0]!.newProgress).toBe(4);
  });
});

// ABS bumps lastUpdate on saves that don't move the position, such as hiding a
// book from Continue Listening, so a newer timestamp alone proves no listening.
describe("computeAbsResults — position unchanged since the last sync", () => {
  const overriddenAt = new Date("2026-08-30T00:00:00Z");
  const savedAfter = new Date("2026-09-02T00:00:00Z");

  it("does not log an unmoved position on a restarted book", () => {
    const abs = makeAbs({ progressPercent: 40, progressUpdatedAt: savedAfter });
    const bookshelf = makeBookshelf({ status: "READING", restartedAt: overriddenAt, absProgress: 40 });
    const { progressUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(progressUpdates).toHaveLength(0);
  });

  it("does not log an unmoved position on a reset book", () => {
    const abs = makeAbs({ progressPercent: 40, progressUpdatedAt: savedAfter });
    const bookshelf = makeBookshelf({ status: "TO_READ", resetAt: overriddenAt, absProgress: 40 });
    const { progressUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(progressUpdates).toHaveLength(0);
  });

  it("does not promote a reset book from an unmoved position", () => {
    const abs = makeAbs({ progressPercent: 40, progressUpdatedAt: savedAfter });
    const bookshelf = makeBookshelf({ status: "TO_READ", resetAt: overriddenAt, absProgress: 40 });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates).toHaveLength(0);
  });

  it("does not clear DNF from an unmoved position higher than Bookshelf's progress", () => {
    const abs = makeAbs({ progressPercent: 40, progressUpdatedAt: savedAfter });
    const bookshelf = makeBookshelf({ status: "DNF", progress: 35, abandonedAt: overriddenAt, absProgress: 40 });
    const { statusUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(statusUpdates).toHaveLength(0);
  });

  it("logs a position that moved back after the Restart", () => {
    const abs = makeAbs({ progressPercent: 4, progressUpdatedAt: savedAfter });
    const bookshelf = makeBookshelf({ status: "READING", restartedAt: overriddenAt, absProgress: 40 });
    const { progressUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(progressUpdates[0]!.newProgress).toBe(4);
  });

  it("logs an unmoved position on a book without an override", () => {
    const abs = makeAbs({ progressPercent: 40, progressUpdatedAt: savedAfter });
    const bookshelf = makeBookshelf({ status: "READING", progress: 30, absProgress: 40 });
    const { progressUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(progressUpdates[0]!.newProgress).toBe(40);
  });
});

describe("computeAbsResults — remembered position", () => {
  it("stores the first position ABS reports", () => {
    const bookshelf = makeBookshelf({ absProgress: null });
    const { positionUpdates } = computeAbsResults([makeAbs({ progressPercent: 40 })], [bookshelf]);
    expect(positionUpdates).toEqual([{ bookshelfBook: bookshelf, newAbsProgress: 40 }]);
  });

  it("stores a moved position the sync ignored because it predates the Restart", () => {
    const abs = makeAbs({ progressPercent: 41, progressUpdatedAt: new Date("2026-08-20T00:00:00Z") });
    const bookshelf = makeBookshelf({
      status: "READING",
      restartedAt: new Date("2026-08-30T00:00:00Z"),
      absProgress: 40,
    });
    const { positionUpdates } = computeAbsResults([abs], [bookshelf]);
    expect(positionUpdates).toEqual([{ bookshelfBook: bookshelf, newAbsProgress: 41 }]);
  });

  it("stores nothing for an unmoved position", () => {
    const { positionUpdates } = computeAbsResults(
      [makeAbs({ progressPercent: 40 })],
      [makeBookshelf({ absProgress: 40 })],
    );
    expect(positionUpdates).toEqual([]);
  });
});

describe("computeAbsResults — a book with an audiobook and an ebook position", () => {
  const restartedAt = new Date("2026-08-30T00:00:00Z");
  const before = new Date("2026-08-20T00:00:00Z");
  const after = new Date("2026-09-02T00:00:00Z");

  it("logs one entry, at the position that is further along", () => {
    const { progressUpdates } = computeAbsResults(
      [makeAbs({ progressPercent: 17 }), makeAbs({ kind: "ebook", progressPercent: 40.3 })],
      [makeBookshelf({ status: "READING" })],
    );
    expect(progressUpdates.map((u) => u.newProgress)).toEqual([40.3]);
  });

  it("joins positions from separate Audiobookshelf items of the same book", () => {
    const { progressUpdates } = computeAbsResults(
      [
        makeAbs({ progressPercent: 50 }),
        makeAbs({ kind: "ebook", absLibraryItemId: "li_2", progressPercent: 30, title: "Blood Pact: A Novel" }),
      ],
      [makeBookshelf({ status: "READING" })],
    );
    expect(progressUpdates.map((u) => u.newProgress)).toEqual([50]);
  });

  it("logs the position newer than a Restart rather than an older one further along", () => {
    const { progressUpdates } = computeAbsResults(
      [
        makeAbs({ progressPercent: 80, progressUpdatedAt: before }),
        makeAbs({ kind: "ebook", progressPercent: 5, progressUpdatedAt: after }),
      ],
      [makeBookshelf({ status: "READING", restartedAt })],
    );
    expect(progressUpdates.map((u) => u.newProgress)).toEqual([5]);
  });

  it("finishes the book from a finished audiobook whose ebook isn't at the end", () => {
    const { statusUpdates } = computeAbsResults(
      [
        makeAbs({ progressPercent: 97, isFinished: true }),
        makeAbs({ kind: "ebook", progressPercent: 98.5, startedAt: after }),
      ],
      [makeBookshelf({ status: "READING" })],
    );
    expect(statusUpdates.map((u) => u.newStatus)).toEqual(["READ"]);
  });

  it("logs a finished ebook's position over that of an audiobook finished before its end", () => {
    const { progressUpdates } = computeAbsResults(
      [
        makeAbs({ progressPercent: 97, isFinished: true }),
        makeAbs({ kind: "ebook", progressPercent: 100, isFinished: true }),
      ],
      [makeBookshelf({ status: "READING" })],
    );
    expect(progressUpdates.map((u) => u.newProgress)).toEqual([100]);
  });

  it("starts the book on the earliest start date of the two", () => {
    const { statusUpdates } = computeAbsResults(
      [
        makeAbs({ progressPercent: 30, startedAt: before }),
        makeAbs({ kind: "ebook", progressPercent: 40, startedAt: after }),
      ],
      [makeBookshelf()],
    );
    expect(statusUpdates.map((u) => u.newStartedAt)).toEqual([before]);
  });

  it("ignores the start date of a position older than a reset", () => {
    const { statusUpdates } = computeAbsResults(
      [
        makeAbs({ progressPercent: 30, startedAt: before, progressUpdatedAt: before }),
        makeAbs({ kind: "ebook", progressPercent: 5, startedAt: after, progressUpdatedAt: after }),
      ],
      [makeBookshelf({ resetAt: restartedAt })],
    );
    expect(statusUpdates.map((u) => u.newStartedAt)).toEqual([after]);
  });

  it("remembers the audiobook's position when the ebook is further along", () => {
    const bookshelf = makeBookshelf({ status: "READING" });
    const { positionUpdates } = computeAbsResults(
      [makeAbs({ progressPercent: 17 }), makeAbs({ kind: "ebook", progressPercent: 40.3 })],
      [bookshelf],
    );
    expect(positionUpdates).toEqual([{ bookshelfBook: bookshelf, newAbsProgress: 17 }]);
  });
});

describe("computeAbsResults — ebook position", () => {
  it("is not remembered as the audiobook's position", () => {
    const { positionUpdates } = computeAbsResults(
      [makeAbs({ kind: "ebook", progressPercent: 40.3 })],
      [makeBookshelf()],
    );
    expect(positionUpdates).toEqual([]);
  });

  it("counts as new after a Restart even at the percentage the audiobook was last at", () => {
    const { progressUpdates } = computeAbsResults(
      [makeAbs({ kind: "ebook", progressPercent: 40, progressUpdatedAt: new Date("2026-09-02T00:00:00Z") })],
      [makeBookshelf({ status: "READING", absProgress: 40, restartedAt: new Date("2026-08-30T00:00:00Z") })],
    );
    expect(progressUpdates.map((u) => u.newProgress)).toEqual([40]);
  });
});

describe("computeAbsResults — progress drop on a READ book", () => {
  it("ignores a progress drop on a READ book", () => {
    const abs = makeAbs({ progressPercent: 5, isFinished: false, progressUpdatedAt: new Date("2026-07-01") });
    const bookshelf = makeBookshelf({ status: "READ", progress: 100, finishedAt: new Date("2026-06-01") });
    const results = computeAbsResults([abs], [bookshelf]);
    expect(results).toEqual({
      statusUpdates: [],
      progressUpdates: [],
      positionUpdates: [{ bookshelfBook: bookshelf, newAbsProgress: 5 }],
      progressSkips: [],
      notInBookshelf: [],
    });
  });
});
