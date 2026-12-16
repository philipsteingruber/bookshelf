import { describe, expect, it } from "vitest";

import type { ReadingProgressKind, ReadStatus } from "@/generated/prisma/enums";

import {
  bookUpdateForDeletion,
  describeHistoryDeletion,
  historyDeletionEffect,
  type HistoryDeletionEntry,
} from "./history-deletion-effect";

const entry = (
  id: string,
  createdAt: string,
  progress: number,
  kind: ReadingProgressKind = "PROGRESS",
  restartedFrom: ReadStatus | null = null,
): HistoryDeletionEntry => ({ id, kind, progress, restartedFrom, createdAt: new Date(createdAt) });

const firstProgress = entry("first", "2025-01-10T12:00:00Z", 20);
const laterProgress = entry("later", "2025-02-10T12:00:00Z", 45);
const abandonment = entry("abandoned", "2025-03-01T12:00:00Z", 45, "ABANDONMENT");
const restart = entry("restart", "2025-05-01T12:00:00Z", 0, "RESTART", "READING");
const afterRestart = entry("after", "2025-05-03T12:00:00Z", 10);

describe("historyDeletionEffect", () => {
  it("leaves the book alone when an Abandonment is deleted", () => {
    const effect = historyDeletionEffect(abandonment, {
      bookStatus: "READING",
      history: [firstProgress, abandonment],
    });

    expect(effect).toEqual({ type: "keepsBook" });
  });

  it("puts the book's progress at its highest remaining progress when other progress remains", () => {
    const effect = historyDeletionEffect(firstProgress, {
      bookStatus: "READING",
      history: [firstProgress, laterProgress],
    });

    expect(effect).toEqual({ type: "updatesProgress", progress: 45 });
  });

  it("measures the remaining progress within the attempt after the latest Restart", () => {
    const secondAfterRestart = entry("second-after", "2025-05-04T12:00:00Z", 15);
    const effect = historyDeletionEffect(secondAfterRestart, {
      bookStatus: "READING",
      history: [laterProgress, restart, afterRestart, secondAfterRestart],
    });

    expect(effect).toEqual({ type: "updatesProgress", progress: 10 });
  });

  it("resets a never-restarted Reading book to To Read when its only progress is deleted", () => {
    const effect = historyDeletionEffect(firstProgress, { bookStatus: "READING", history: [firstProgress] });

    expect(effect).toEqual({ type: "resetsBook", progress: 0, status: "TO_READ" });
  });

  it("keeps a DNF book DNF when its only progress is deleted", () => {
    const effect = historyDeletionEffect(firstProgress, {
      bookStatus: "DNF",
      history: [firstProgress, abandonment],
    });

    expect(effect).toEqual({ type: "resetsBook", progress: 0 });
  });

  it("resets a restarted book to the Restart's zero, keeping it Reading, when the attempt's only progress is deleted", () => {
    const effect = historyDeletionEffect(afterRestart, {
      bookStatus: "READING",
      history: [laterProgress, restart, afterRestart],
    });

    expect(effect).toEqual({ type: "resetsBook", progress: 0 });
  });

  it("undoes a Restart by restoring the book as it was before it", () => {
    const effect = historyDeletionEffect(restart, {
      bookStatus: "READING",
      history: [firstProgress, laterProgress, restart],
    });

    expect(effect).toEqual({
      type: "undoesRestart",
      progress: 45,
      status: "READING",
      startedAt: firstProgress.createdAt,
    });
  });
});

describe("bookUpdateForDeletion", () => {
  it("updates nothing when the book stays as it is", () => {
    expect(bookUpdateForDeletion({ type: "keepsBook" })).toBeNull();
  });

  it("updates only the progress when progress remains", () => {
    expect(bookUpdateForDeletion({ type: "updatesProgress", progress: 45 })).toEqual({ progress: 45 });
  });

  it("updates the status a reset moves the book to", () => {
    expect(bookUpdateForDeletion({ type: "resetsBook", progress: 0, status: "TO_READ" })).toEqual({
      progress: 0,
      status: "TO_READ",
    });
  });

  it("restores the book's whole earlier state when a Restart is undone", () => {
    const startedAt = new Date("2025-01-10T12:00:00Z");

    expect(bookUpdateForDeletion({ type: "undoesRestart", progress: 45, status: "DNF", startedAt })).toEqual({
      progress: 45,
      status: "DNF",
      startedAt,
    });
  });

  it("keeps the start date of an undone Restart with none to restore", () => {
    expect(bookUpdateForDeletion({ type: "undoesRestart", progress: 0, status: "READING", startedAt: null })).toEqual({
      progress: 0,
      status: "READING",
    });
  });
});

describe("describeHistoryDeletion", () => {
  it("says the book stays as it is when it does", () => {
    expect(describeHistoryDeletion({ type: "keepsBook" })).toBe("The book's progress and status stay as they are.");
  });

  it("says nothing extra when other progress remains", () => {
    expect(describeHistoryDeletion({ type: "updatesProgress", progress: 45 })).toBeNull();
  });

  it("warns that the book goes back to To Read when the reset moves it there", () => {
    expect(describeHistoryDeletion({ type: "resetsBook", progress: 0, status: "TO_READ" })).toBe(
      "This will reset progress to 0 and set status to To read.",
    );
  });

  it("warns that progress goes back to zero when the reset keeps the status", () => {
    expect(describeHistoryDeletion({ type: "resetsBook", progress: 0 })).toBe("This will reset progress to 0.");
  });

  it("says an undone Restart returns the book to DNF at its earlier progress", () => {
    expect(describeHistoryDeletion({ type: "undoesRestart", progress: 45, status: "DNF", startedAt: null })).toBe(
      "This undoes the Restart: the book goes back to DNF at 45%.",
    );
  });

  it("says an undone Restart returns the book's progress to its earlier value", () => {
    expect(describeHistoryDeletion({ type: "undoesRestart", progress: 45, status: "READING", startedAt: null })).toBe(
      "This undoes the Restart: the book's progress goes back to 45%.",
    );
  });
});
