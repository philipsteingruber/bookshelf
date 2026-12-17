import { describe, expect, it, vi } from "vitest";

import { READING_ROW_WHERE } from "@/lib/reading/progress-kind";
import { createMockDb } from "@/lib/test-utils";

import { getProgressBefore } from "./progress-before";

const cutoff = new Date("2026-10-03T12:00:00Z");
const recent = new Date("2026-10-04T08:00:00Z");

describe("getProgressBefore", () => {
  it("returns null when the book has no progress rows", async () => {
    const db = createMockDb();

    const result = await getProgressBefore(
      db,
      { id: 1, resetAt: null, restartedAt: null, latestProgressAt: undefined },
      cutoff,
    );

    expect(result).toBeNull();
  });

  it("returns null when the latest row is older than the cutoff", async () => {
    const db = createMockDb();

    const result = await getProgressBefore(
      db,
      { id: 1, resetAt: null, restartedAt: null, latestProgressAt: new Date("2026-10-01T20:00:00Z") },
      cutoff,
    );

    expect(result).toBeNull();
  });

  it("returns the progress of the newest row before the cutoff", async () => {
    const db = createMockDb();
    vi.mocked(db.readingProgress.findFirst).mockResolvedValue({ progress: 40 } as never);

    const result = await getProgressBefore(
      db,
      { id: 1, resetAt: null, restartedAt: null, latestProgressAt: recent },
      cutoff,
    );

    expect(result).toBe(40);
  });

  it("returns zero when every row falls inside the recent window", async () => {
    const db = createMockDb();
    vi.mocked(db.readingProgress.findFirst).mockResolvedValue(null);

    const result = await getProgressBefore(
      db,
      { id: 1, resetAt: null, restartedAt: null, latestProgressAt: recent },
      cutoff,
    );

    expect(result).toBe(0);
  });

  it("ignores rows from before the reset date", async () => {
    const db = createMockDb();
    vi.mocked(db.readingProgress.findFirst).mockResolvedValue(null);
    const resetAt = new Date("2026-09-01T00:00:00Z");

    await getProgressBefore(db, { id: 1, resetAt, restartedAt: null, latestProgressAt: recent }, cutoff);

    expect(db.readingProgress.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ bookId: 1, createdAt: { lt: cutoff, gte: resetAt } }),
      }),
    );
  });

  it("ignores rows from before the latest Restart", async () => {
    const db = createMockDb();
    vi.mocked(db.readingProgress.findFirst).mockResolvedValue(null);
    const restartedAt = new Date("2026-09-15T00:00:00Z");

    await getProgressBefore(db, { id: 1, resetAt: null, restartedAt, latestProgressAt: recent }, cutoff);

    expect(db.readingProgress.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ createdAt: { lt: cutoff, gte: restartedAt } }),
      }),
    );
  });

  it("bounds the anchor by the Restart when it is newer than the reset", async () => {
    const db = createMockDb();
    vi.mocked(db.readingProgress.findFirst).mockResolvedValue(null);
    const resetAt = new Date("2026-09-01T00:00:00Z");
    const restartedAt = new Date("2026-09-15T00:00:00Z");

    await getProgressBefore(db, { id: 1, resetAt, restartedAt, latestProgressAt: recent }, cutoff);

    expect(db.readingProgress.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ createdAt: { lt: cutoff, gte: restartedAt } }),
      }),
    );
  });

  it("bounds the anchor by the reset when it is newer than the Restart", async () => {
    const db = createMockDb();
    vi.mocked(db.readingProgress.findFirst).mockResolvedValue(null);
    const restartedAt = new Date("2026-09-01T00:00:00Z");
    const resetAt = new Date("2026-09-15T00:00:00Z");

    await getProgressBefore(db, { id: 1, resetAt, restartedAt, latestProgressAt: recent }, cutoff);

    expect(db.readingProgress.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ createdAt: { lt: cutoff, gte: resetAt } }),
      }),
    );
  });

  it("anchors on logged progress only, never on an Abandonment entry", async () => {
    const db = createMockDb();
    vi.mocked(db.readingProgress.findFirst).mockResolvedValue(null);

    await getProgressBefore(db, { id: 1, resetAt: null, restartedAt: null, latestProgressAt: recent }, cutoff);

    expect(db.readingProgress.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining(READING_ROW_WHERE) }),
    );
  });
});
