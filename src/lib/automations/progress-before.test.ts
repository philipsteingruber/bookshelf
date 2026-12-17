import { describe, expect, it, vi } from "vitest";

import { READING_ROW_WHERE } from "@/lib/reading/progress-kind";
import { createMockDb } from "@/lib/test-utils";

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

  it("returns zero when no logged progress lies inside the window", async () => {
    const db = createMockDb();
    vi.mocked(db.readingProgress.findFirst).mockResolvedValue(null);

    const result = await getProgressBefore(db, book, cutoff);

    expect(result).toBe(0);
  });

  it("anchors on logged progress only, never on an Abandonment entry", async () => {
    const db = createMockDb();
    vi.mocked(db.readingProgress.findFirst).mockResolvedValue(null);

    await getProgressBefore(db, book, cutoff);

    expect(db.readingProgress.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining(READING_ROW_WHERE) }),
    );
  });
});
