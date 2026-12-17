import { describe, expect, it } from "vitest";

import type { ReadingProgressKind } from "@/generated/prisma/enums";

import { type RestartUndoEntry, stateBeforeRestart } from "./restart-undo";

const entry = (
  id: string,
  createdAt: string,
  progress: number,
  kind: ReadingProgressKind = "PROGRESS",
): RestartUndoEntry => ({ id, kind, progress, createdAt: new Date(createdAt) });

const restart = entry("restart", "2025-05-01T12:00:00Z", 0, "RESTART");
const firstProgress = entry("first", "2025-01-10T12:00:00Z", 20);
const laterProgress = entry("later", "2025-02-10T12:00:00Z", 45);

describe("stateBeforeRestart", () => {
  it("restores the progress of the entry before the Restart", () => {
    expect(stateBeforeRestart(restart, [laterProgress, firstProgress, restart]).progress).toBe(45);
  });

  it("restores the progress of the latest progress entry when an Abandonment comes between it and the Restart", () => {
    const abandonedLater = entry("abandoned", "2025-03-01T12:00:00Z", 70, "ABANDONMENT");

    expect(stateBeforeRestart(restart, [firstProgress, laterProgress, abandonedLater, restart]).progress).toBe(45);
  });

  it("restores zero progress when the Restart directly follows an earlier Restart", () => {
    const previousRestart = entry("previous-restart", "2025-04-01T12:00:00Z", 0, "RESTART");

    expect(stateBeforeRestart(restart, [laterProgress, previousRestart, restart]).progress).toBe(0);
  });

  it("restores zero progress when nothing precedes the Restart", () => {
    expect(stateBeforeRestart(restart, [restart]).progress).toBe(0);
  });

  it("dates the restored start from the earliest entry when the book was never restarted before", () => {
    expect(stateBeforeRestart(restart, [laterProgress, firstProgress, restart]).startedAt).toEqual(
      firstProgress.createdAt,
    );
  });

  it("dates the restored start from the previous Restart when there is one", () => {
    const previousRestart = entry("previous-restart", "2025-02-01T12:00:00Z", 0, "RESTART");

    expect(stateBeforeRestart(restart, [firstProgress, previousRestart, laterProgress, restart]).startedAt).toEqual(
      previousRestart.createdAt,
    );
  });

  it("restores no start date when nothing precedes the Restart", () => {
    expect(stateBeforeRestart(restart, [restart]).startedAt).toBeNull();
  });
});
