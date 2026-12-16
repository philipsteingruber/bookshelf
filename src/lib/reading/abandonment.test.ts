import { describe, expect, it } from "vitest";

import { abandonmentEntry, isAbandonment, latestAbandonmentDate } from "./abandonment";

describe("isAbandonment", () => {
  it("abandons a book that moves to DNF from another status", () => {
    expect(isAbandonment("READING", "DNF")).toBe(true);
  });

  it("abandons nothing when a DNF book is marked DNF again", () => {
    expect(isAbandonment("DNF", "DNF")).toBe(false);
  });

  it("abandons nothing when the book moves to a status other than DNF", () => {
    expect(isAbandonment("READING", "READ")).toBe(false);
  });

  it("abandons nothing when the status doesn't change", () => {
    expect(isAbandonment("READING", null)).toBe(false);
  });
});

describe("abandonmentEntry", () => {
  const book = { id: 7, userId: "user-1", progress: 42 };
  const abandonedAt = new Date("2026-12-01T10:00:00Z");

  it("marks the entry as an Abandonment", () => {
    expect(abandonmentEntry(book, abandonedAt).kind).toBe("ABANDONMENT");
  });

  it("carries the book's current progress so the entry credits no pages", () => {
    expect(abandonmentEntry(book, abandonedAt).progress).toBe(42);
  });

  it("dates the entry to the moment the book was abandoned", () => {
    expect(abandonmentEntry(book, abandonedAt).createdAt).toBe(abandonedAt);
  });

  it("belongs to the abandoned book", () => {
    expect(abandonmentEntry(book, abandonedAt).bookId).toBe(7);
  });

  it("belongs to the abandoned book's owner", () => {
    expect(abandonmentEntry(book, abandonedAt).userId).toBe("user-1");
  });
});

describe("latestAbandonmentDate", () => {
  const earlier = new Date("2025-03-01T10:00:00Z");
  const later = new Date("2026-06-01T10:00:00Z");

  it("dates the book's abandonment to its latest Abandonment entry", () => {
    const entries = [
      { kind: "ABANDONMENT" as const, createdAt: later },
      { kind: "ABANDONMENT" as const, createdAt: earlier },
    ];
    expect(latestAbandonmentDate(entries)).toEqual(later);
  });

  it("ignores progress entries newer than the latest Abandonment", () => {
    const entries = [
      { kind: "ABANDONMENT" as const, createdAt: earlier },
      { kind: "PROGRESS" as const, createdAt: later },
    ];
    expect(latestAbandonmentDate(entries)).toEqual(earlier);
  });

  it("is null for a book that was never abandoned", () => {
    expect(latestAbandonmentDate([{ kind: "PROGRESS" as const, createdAt: later }])).toBeNull();
  });
});
