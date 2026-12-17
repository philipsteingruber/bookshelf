import { describe, expect, it, vi } from "vitest";

import type { ReadingProgress } from "@/generated/prisma/client";
import { createFakeReadingProgress, createMockDb, findFirstIn } from "@/lib/test-utils";

import { getProgressBefore, progressBeforeWindow } from "./progress-before";

const cutoff = new Date("2026-10-03T12:00:00Z");
const recent = new Date("2026-10-04T08:00:00Z");

describe("progressBeforeWindow", () => {
  it("is null when the book has no progress rows", () => {
    const window = progressBeforeWindow({ resetAt: null, restartedAt: null, latestProgressAt: undefined }, cutoff);

    expect(window).toBeNull();
  });

  it("is null when the latest row is older than the cutoff", () => {
    const window = progressBeforeWindow(
      { resetAt: null, restartedAt: null, latestProgressAt: new Date("2026-10-01T20:00:00Z") },
      cutoff,
    );

    expect(window).toBeNull();
  });

  it("ends just before the cutoff", () => {
    const window = progressBeforeWindow({ resetAt: null, restartedAt: null, latestProgressAt: recent }, cutoff);

    expect(window?.lt).toEqual(cutoff);
  });

  it("has no start when the book was never reset or restarted", () => {
    const window = progressBeforeWindow({ resetAt: null, restartedAt: null, latestProgressAt: recent }, cutoff);

    expect(window?.gte).toBeUndefined();
  });

  it("starts at the reset date", () => {
    const resetAt = new Date("2026-09-01T00:00:00Z");

    const window = progressBeforeWindow({ resetAt, restartedAt: null, latestProgressAt: recent }, cutoff);

    expect(window?.gte).toEqual(resetAt);
  });

  it("starts at the latest Restart", () => {
    const restartedAt = new Date("2026-09-15T00:00:00Z");

    const window = progressBeforeWindow({ resetAt: null, restartedAt, latestProgressAt: recent }, cutoff);

    expect(window?.gte).toEqual(restartedAt);
  });

  it("starts at the Restart when it is newer than the reset", () => {
    const resetAt = new Date("2026-09-01T00:00:00Z");
    const restartedAt = new Date("2026-09-15T00:00:00Z");

    const window = progressBeforeWindow({ resetAt, restartedAt, latestProgressAt: recent }, cutoff);

    expect(window?.gte).toEqual(restartedAt);
  });

  it("starts at the reset when it is newer than the Restart", () => {
    const restartedAt = new Date("2026-09-01T00:00:00Z");
    const resetAt = new Date("2026-09-15T00:00:00Z");

    const window = progressBeforeWindow({ resetAt, restartedAt, latestProgressAt: recent }, cutoff);

    expect(window?.gte).toEqual(resetAt);
  });
});

describe("getProgressBefore", () => {
  const book = { id: 1, resetAt: null, restartedAt: null, latestProgressAt: recent };
  const entryAt = (createdAt: string, progress: number, kind: ReadingProgress["kind"] = "PROGRESS"): ReadingProgress =>
    createFakeReadingProgress({
      id: `${kind}-${createdAt}`,
      bookId: book.id,
      progress,
      kind,
      createdAt: new Date(createdAt),
    });

  /** A database holding `history`, answering the anchor lookup the way Postgres would. */
  const dbWith = (history: ReadingProgress[]): ReturnType<typeof createMockDb> => {
    const db = createMockDb();
    vi.mocked(db.readingProgress.findFirst).mockImplementation(
      findFirstIn(history) as unknown as typeof db.readingProgress.findFirst,
    );
    return db;
  };

  it("returns null when the book has no activity since the cutoff", async () => {
    const db = dbWith([entryAt("2026-10-01T20:00:00Z", 40)]);

    const result = await getProgressBefore(db, { ...book, latestProgressAt: new Date("2026-10-01T20:00:00Z") }, cutoff);

    expect(result).toBeNull();
  });

  it("returns the progress of the newest row before the cutoff", async () => {
    const db = dbWith([
      entryAt("2026-10-01T20:00:00Z", 20),
      entryAt("2026-10-02T20:00:00Z", 40),
      entryAt("2026-10-04T08:00:00Z", 60),
    ]);

    const result = await getProgressBefore(db, book, cutoff);

    expect(result).toBe(40);
  });

  it("returns zero when every row falls inside the recent window", async () => {
    const db = dbWith([entryAt("2026-10-04T08:00:00Z", 60)]);

    const result = await getProgressBefore(db, book, cutoff);

    expect(result).toBe(0);
  });

  it("returns zero when every row before the cutoff belongs to an earlier attempt", async () => {
    const db = dbWith([entryAt("2026-09-10T08:00:00Z", 80), entryAt("2026-10-04T08:00:00Z", 10)]);

    const result = await getProgressBefore(db, { ...book, restartedAt: new Date("2026-09-15T00:00:00Z") }, cutoff);

    expect(result).toBe(0);
  });

  it("anchors on logged progress only, never on an Abandonment entry", async () => {
    const db = dbWith([
      entryAt("2026-10-01T20:00:00Z", 40),
      entryAt("2026-10-02T20:00:00Z", 45, "ABANDONMENT"),
      entryAt("2026-10-04T08:00:00Z", 60),
    ]);

    const result = await getProgressBefore(db, book, cutoff);

    expect(result).toBe(40);
  });
});
