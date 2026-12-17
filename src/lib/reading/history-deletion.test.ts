import { describe, expect, it } from "vitest";

import type { ReadingProgressKind, ReadStatus } from "@/generated/prisma/enums";

import {
  bookUpdateForDeletion,
  describeHistoryDeletion,
  type HistoryDeletionEffect,
  type HistoryDeletionEntry,
  type HistoryDeletionPlan,
  planHistoryDeletion,
} from "./history-deletion";

const entry = (
  id: string,
  createdAt: string,
  progress: number,
  kind: ReadingProgressKind = "PROGRESS",
): HistoryDeletionEntry => ({ id, kind, progress, createdAt: new Date(createdAt) });

const firstProgress = entry("first", "2025-01-10T12:00:00Z", 20);
const laterProgress = entry("later", "2025-02-10T12:00:00Z", 45);
const abandonment = entry("abandoned", "2025-03-01T12:00:00Z", 45, "ABANDONMENT");
const restart = entry("restart", "2025-05-01T12:00:00Z", 0, "RESTART");
const afterRestart = entry("after", "2025-05-03T12:00:00Z", 10);

const plan = (
  target: HistoryDeletionEntry,
  bookStatus: ReadStatus,
  history: HistoryDeletionEntry[],
): HistoryDeletionPlan => planHistoryDeletion(target, { bookStatus, history });

/** The effect of a deletion the plan allows; fails the test when the plan refuses it. */
const effectOf = (deletionPlan: HistoryDeletionPlan): HistoryDeletionEffect => {
  if (!("effect" in deletionPlan)) {
    throw new Error(`Expected the deletion to be allowed, but it was refused: ${deletionPlan.refused}`);
  }
  return deletionPlan.effect;
};

/** The reason a deletion is refused, or null when the plan allows it. */
const refusalOf = (deletionPlan: HistoryDeletionPlan): string | null =>
  "refused" in deletionPlan ? deletionPlan.refused : null;

describe("planHistoryDeletion", () => {
  describe("for logged progress", () => {
    it("allows deleting it whatever the book's status", () => {
      expect(refusalOf(plan(firstProgress, "DNF", [firstProgress, abandonment]))).toBeNull();
    });

    it("puts the book's progress at its highest remaining progress when other progress remains", () => {
      expect(effectOf(plan(firstProgress, "READING", [firstProgress, laterProgress]))).toEqual({
        type: "updatesProgress",
        progress: 45,
      });
    });

    it("measures the remaining progress within the attempt after the latest Restart", () => {
      const secondAfterRestart = entry("second-after", "2025-05-04T12:00:00Z", 15);

      expect(
        effectOf(plan(secondAfterRestart, "READING", [laterProgress, restart, afterRestart, secondAfterRestart])),
      ).toEqual({ type: "updatesProgress", progress: 10 });
    });

    it("resets a never-restarted Reading book to To Read when its only progress is deleted", () => {
      expect(effectOf(plan(firstProgress, "READING", [firstProgress]))).toEqual({
        type: "resetsBook",
        progress: 0,
        status: "TO_READ",
      });
    });

    it("keeps a DNF book DNF when its only progress is deleted", () => {
      expect(effectOf(plan(firstProgress, "DNF", [firstProgress, abandonment]))).toEqual({
        type: "resetsBook",
        progress: 0,
      });
    });

    it("resets a restarted book to the Restart's zero, keeping it Reading, when the attempt's only progress is deleted", () => {
      expect(effectOf(plan(afterRestart, "READING", [laterProgress, restart, afterRestart]))).toEqual({
        type: "resetsBook",
        progress: 0,
      });
    });
  });

  describe("for an Abandonment", () => {
    const olderAbandonment = entry("abandoned-2024", "2024-06-01T12:00:00Z", 30, "ABANDONMENT");
    const history = [olderAbandonment, laterProgress, abandonment];

    it("refuses deleting the latest Abandonment of a DNF book", () => {
      expect(refusalOf(plan(abandonment, "DNF", history))).toMatch(/DNF/);
    });

    it("allows deleting an older Abandonment of a DNF book", () => {
      expect(refusalOf(plan(olderAbandonment, "DNF", history))).toBeNull();
    });

    it("allows deleting the latest Abandonment once the book is no longer DNF", () => {
      expect(refusalOf(plan(abandonment, "READING", history))).toBeNull();
    });

    it("leaves the book alone when an Abandonment is deleted", () => {
      expect(effectOf(plan(abandonment, "READING", [firstProgress, abandonment]))).toEqual({ type: "keepsBook" });
    });
  });

  describe("for a Restart", () => {
    it("allows deleting a Restart that is the book's latest entry", () => {
      expect(refusalOf(plan(restart, "READING", [firstProgress, laterProgress, restart]))).toBeNull();
    });

    it("refuses deleting a Restart once progress has been logged after it", () => {
      expect(refusalOf(plan(restart, "READING", [firstProgress, restart, afterRestart]))).toMatch(/after/);
    });

    it("refuses deleting a Restart once the book has been abandoned after it", () => {
      const abandonedAfterRestart = entry("abandoned-after", "2025-05-02T12:00:00Z", 0, "ABANDONMENT");

      expect(refusalOf(plan(restart, "DNF", [firstProgress, restart, abandonedAfterRestart]))).toMatch(/after/);
    });

    it("refuses deleting a Restart of a book marked Read since", () => {
      expect(refusalOf(plan(restart, "READ", [firstProgress, restart]))).toMatch(/Reading/);
    });

    it("undoes the Restart by restoring the progress of the latest progress entry before it", () => {
      expect(effectOf(plan(restart, "READING", [firstProgress, laterProgress, restart]))).toMatchObject({
        type: "undoesRestart",
        progress: 45,
      });
    });

    it("restores the progress of the latest progress entry when an Abandonment comes between it and the Restart", () => {
      const abandonedLater = entry("abandoned-later", "2025-03-01T12:00:00Z", 70, "ABANDONMENT");

      expect(effectOf(plan(restart, "READING", [firstProgress, laterProgress, abandonedLater, restart]))).toMatchObject(
        { progress: 45 },
      );
    });

    it("restores zero progress when the Restart directly follows an earlier Restart", () => {
      const previousRestart = entry("previous-restart", "2025-04-01T12:00:00Z", 0, "RESTART");

      expect(effectOf(plan(restart, "READING", [laterProgress, previousRestart, restart]))).toMatchObject({
        progress: 0,
      });
    });

    it("restores zero progress when nothing precedes the Restart", () => {
      expect(effectOf(plan(restart, "READING", [restart]))).toMatchObject({ progress: 0 });
    });

    it("dates the restored start from the earliest entry when the book was never restarted before", () => {
      expect(effectOf(plan(restart, "READING", [laterProgress, firstProgress, restart]))).toMatchObject({
        startedAt: firstProgress.createdAt,
      });
    });

    it("dates the restored start from the previous Restart when there is one", () => {
      const previousRestart = entry("previous-restart", "2025-02-01T12:00:00Z", 0, "RESTART");

      expect(
        effectOf(plan(restart, "READING", [firstProgress, previousRestart, laterProgress, restart])),
      ).toMatchObject({ startedAt: previousRestart.createdAt });
    });

    it("restores no start date when nothing precedes the Restart", () => {
      expect(effectOf(plan(restart, "READING", [restart]))).toMatchObject({ startedAt: null });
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

  it("restores the book's earlier progress state when a Restart is undone", () => {
    const startedAt = new Date("2025-01-10T12:00:00Z");

    expect(bookUpdateForDeletion({ type: "undoesRestart", progress: 45, startedAt })).toMatchObject({
      progress: 45,
      startedAt,
    });
  });

  it("leaves the book Reading when a Restart is undone", () => {
    expect(bookUpdateForDeletion({ type: "undoesRestart", progress: 45, startedAt: null })?.status).toBe("READING");
  });

  it("keeps the start date of an undone Restart with none to restore", () => {
    expect(bookUpdateForDeletion({ type: "undoesRestart", progress: 0, startedAt: null })).toEqual({
      progress: 0,
      status: "READING",
    });
  });
});

describe("describeHistoryDeletion", () => {
  it("says the book stays as it is when the deleted entry is a marker that records no reading", () => {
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

  it("says an undone Restart restores the earlier progress with the book staying Reading", () => {
    expect(describeHistoryDeletion({ type: "undoesRestart", progress: 45, startedAt: null })).toBe(
      "This undoes the Restart: the book's progress goes back to 45% and the book stays Reading.",
    );
  });
});
