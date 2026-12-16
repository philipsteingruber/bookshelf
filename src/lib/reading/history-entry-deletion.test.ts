import { describe, expect, it } from "vitest";

import type { ReadingProgressKind, ReadStatus } from "@/generated/prisma/enums";

import { type DeletableHistoryEntry, historyEntryDeletionRefusal } from "./history-entry-deletion";

const entry = (id: string, createdAt: string, kind: ReadingProgressKind = "PROGRESS"): DeletableHistoryEntry => ({
  id,
  kind,
  createdAt: new Date(createdAt),
});

const olderAbandonment = entry("abandoned-2024", "2024-06-01T12:00:00Z", "ABANDONMENT");
const progressBetween = entry("progress", "2025-01-10T12:00:00Z");
const latestAbandonment = entry("abandoned-2025", "2025-03-01T12:00:00Z", "ABANDONMENT");
const history = [olderAbandonment, progressBetween, latestAbandonment];

const refusalFor = (target: DeletableHistoryEntry, bookStatus: ReadStatus): string | null =>
  historyEntryDeletionRefusal(target, { bookStatus, history });

describe("historyEntryDeletionRefusal", () => {
  it("allows deleting logged progress", () => {
    expect(refusalFor(progressBetween, "DNF")).toBeNull();
  });

  it("refuses deleting the latest Abandonment of a DNF book", () => {
    expect(refusalFor(latestAbandonment, "DNF")).toMatch(/DNF/);
  });

  it("allows deleting an older Abandonment of a DNF book", () => {
    expect(refusalFor(olderAbandonment, "DNF")).toBeNull();
  });

  it("allows deleting the latest Abandonment once the book is no longer DNF", () => {
    expect(refusalFor(latestAbandonment, "READING")).toBeNull();
  });

  it("refuses deleting a Restart", () => {
    const restart = entry("restart", "2025-04-01T12:00:00Z", "RESTART");

    expect(historyEntryDeletionRefusal(restart, { bookStatus: "READING", history: [...history, restart] })).toMatch(
      /Restart/,
    );
  });
});
