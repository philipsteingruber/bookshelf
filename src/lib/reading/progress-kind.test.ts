import { describe, expect, it } from "vitest";

import type { ReadingProgress } from "@/generated/prisma/client";
import { createFakeReadingProgress, findFirstIn } from "@/lib/test-utils";

import {
  CREDIT_BASELINE_WHERE,
  currentAttemptReadingRows,
  HISTORY_MARKER_DATES_QUERY,
  historyMarkers,
  isAbandonmentEntry,
  isRestartEntry,
  latestAbandonmentDate,
  LATEST_READING_ROW_QUERY,
  latestRestartDate,
  READING_ROW_WHERE,
  RESET_ERASED_WHERE,
  RESTART_WHERE,
} from "./progress-kind";

describe("currentAttemptReadingRows", () => {
  const entry = (
    id: string,
    createdAt: string,
    kind: "PROGRESS" | "ABANDONMENT" | "RESTART" = "PROGRESS",
  ): { id: string; kind: "PROGRESS" | "ABANDONMENT" | "RESTART"; createdAt: Date } => ({
    id,
    kind,
    createdAt: new Date(createdAt),
  });

  it("keeps every reading row of a book that was never restarted", () => {
    const entries = [entry("first", "2026-01-01"), entry("second", "2026-01-05")];

    expect(currentAttemptReadingRows(entries).map((row) => row.id)).toEqual(["first", "second"]);
  });

  it("keeps only the reading rows after the latest Restart", () => {
    const entries = [
      entry("before-first", "2026-01-01"),
      entry("first-restart", "2026-01-02", "RESTART"),
      entry("before-latest", "2026-01-03"),
      entry("latest-restart", "2026-01-04", "RESTART"),
      entry("after", "2026-01-05"),
    ];

    expect(currentAttemptReadingRows(entries).map((row) => row.id)).toEqual(["after"]);
  });

  it("leaves out Abandonment entries in the current attempt", () => {
    const entries = [entry("read", "2026-01-01"), entry("abandoned", "2026-01-02", "ABANDONMENT")];

    expect(currentAttemptReadingRows(entries).map((row) => row.id)).toEqual(["read"]);
  });
});

describe("latestRestartDate", () => {
  const earlier = new Date("2026-03-01");
  const later = new Date("2026-09-01");

  it("returns null when the book was never restarted", () => {
    const entries = [
      { kind: "PROGRESS" as const, createdAt: earlier },
      { kind: "ABANDONMENT" as const, createdAt: later },
    ];

    expect(latestRestartDate(entries)).toBeNull();
  });

  it("returns the date of the newest Restart", () => {
    const entries = [
      { kind: "RESTART" as const, createdAt: later },
      { kind: "RESTART" as const, createdAt: earlier },
    ];

    expect(latestRestartDate(entries)).toEqual(later);
  });

  it("ignores logged progress newer than the latest Restart", () => {
    const entries = [
      { kind: "RESTART" as const, createdAt: earlier },
      { kind: "PROGRESS" as const, createdAt: later },
    ];

    expect(latestRestartDate(entries)).toEqual(earlier);
  });
});

describe("latestAbandonmentDate", () => {
  const earlier = new Date("2026-03-01");
  const later = new Date("2026-09-01");

  it("returns null when the book was never abandoned", () => {
    const entries = [
      { kind: "PROGRESS" as const, createdAt: earlier },
      { kind: "RESTART" as const, createdAt: later },
    ];

    expect(latestAbandonmentDate(entries)).toBeNull();
  });

  it("returns the date of the newest Abandonment", () => {
    const entries = [
      { kind: "ABANDONMENT" as const, createdAt: later },
      { kind: "ABANDONMENT" as const, createdAt: earlier },
    ];

    expect(latestAbandonmentDate(entries)).toEqual(later);
  });

  it("ignores a Restart newer than the latest Abandonment", () => {
    const entries = [
      { kind: "ABANDONMENT" as const, createdAt: earlier },
      { kind: "RESTART" as const, createdAt: later },
    ];

    expect(latestAbandonmentDate(entries)).toEqual(earlier);
  });
});

describe("isRestartEntry", () => {
  it("accepts a Restart", () => {
    expect(isRestartEntry({ kind: "RESTART" })).toBe(true);
  });

  it("rejects logged progress", () => {
    expect(isRestartEntry({ kind: "PROGRESS" })).toBe(false);
  });

  it("rejects an Abandonment", () => {
    expect(isRestartEntry({ kind: "ABANDONMENT" })).toBe(false);
  });
});

describe("isAbandonmentEntry", () => {
  it("accepts an Abandonment", () => {
    expect(isAbandonmentEntry({ kind: "ABANDONMENT" })).toBe(true);
  });

  it("rejects logged progress", () => {
    expect(isAbandonmentEntry({ kind: "PROGRESS" })).toBe(false);
  });

  it("rejects a Restart", () => {
    expect(isAbandonmentEntry({ kind: "RESTART" })).toBe(false);
  });
});

describe("historyMarkers", () => {
  it("keeps Abandonments and Restarts but no logged progress", () => {
    const entries = [
      { id: "read", kind: "PROGRESS" as const },
      { id: "abandoned", kind: "ABANDONMENT" as const },
      { id: "restarted", kind: "RESTART" as const },
    ];

    expect(historyMarkers(entries).map((entry) => entry.id)).toEqual(["abandoned", "restarted"]);
  });
});

describe("LATEST_READING_ROW_QUERY", () => {
  const entry = (kind: ReadingProgress["kind"], createdAt: string): ReadingProgress =>
    createFakeReadingProgress({ id: `${kind}-${createdAt}`, kind, createdAt: new Date(createdAt) });

  it.each(["ABANDONMENT", "RESTART"] as const)(
    "picks the book's latest logged progress over a later %s entry",
    async (kind) => {
      const logged = entry("PROGRESS", "2025-03-01T12:00:00Z");
      const marker = entry(kind, "2025-03-02T12:00:00Z");

      const latest = await findFirstIn([logged, marker])(LATEST_READING_ROW_QUERY);

      expect(latest).toBe(logged);
    },
  );

  it("picks the book's latest logged progress over earlier logged progress", async () => {
    const earlier = entry("PROGRESS", "2025-03-01T12:00:00Z");
    const later = entry("PROGRESS", "2025-03-02T12:00:00Z");

    const latest = await findFirstIn([later, earlier])(LATEST_READING_ROW_QUERY);

    expect(latest).toBe(later);
  });
});

describe("Prisma kind filters", () => {
  it("selects only logged progress as reading rows", () => {
    expect(READING_ROW_WHERE).toEqual({ kind: { in: ["PROGRESS"] } });
  });

  it("selects logged progress and Restarts as credit baselines", () => {
    expect(CREDIT_BASELINE_WHERE).toEqual({ kind: { in: ["PROGRESS", "RESTART"] } });
  });

  it("erases logged progress and Restarts on a reset, keeping Abandonments", () => {
    expect(RESET_ERASED_WHERE).toEqual({ kind: { in: ["PROGRESS", "RESTART"] } });
  });

  it("selects Restarts alone as attempt starts", () => {
    expect(RESTART_WHERE).toEqual({ kind: { in: ["RESTART"] } });
  });

  it("fetches Abandonments and Restarts as the override markers", () => {
    expect(HISTORY_MARKER_DATES_QUERY.where).toEqual({ kind: { in: ["ABANDONMENT", "RESTART"] } });
  });
});
