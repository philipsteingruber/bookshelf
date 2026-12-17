import { describe, expect, it } from "vitest";

import type { ReadingProgressKind } from "@/generated/prisma/enums";
import { createFakeReadingProgressWithProgressSinceLast } from "@/lib/test-utils";
import type { ReadingProgressWithProgressSinceLast } from "@/lib/types/reading";

import { buildProgressHistoryRows } from "./progress-history-rows";

const entry = (
  id: string,
  createdAt: string,
  progress: number,
  kind: ReadingProgressKind = "PROGRESS",
): ReadingProgressWithProgressSinceLast =>
  createFakeReadingProgressWithProgressSinceLast({ id, createdAt: new Date(createdAt), progress, kind });

describe("buildProgressHistoryRows", () => {
  it("shows an Abandonment entry as an Abandoned marker row", () => {
    const rows = buildProgressHistoryRows(
      [entry("a", "2025-03-01T12:00:00Z", 30), entry("b", "2025-03-05T12:00:00Z", 30, "ABANDONMENT")],
      "UTC",
    );

    expect(rows.at(-1)).toEqual({
      type: "marker",
      kind: "ABANDONMENT",
      id: "b",
      createdAt: new Date("2025-03-05T12:00:00Z"),
    });
  });

  it("keeps the day's progress row when the book was abandoned on the same day", () => {
    const rows = buildProgressHistoryRows(
      [entry("a", "2025-03-01T12:00:00Z", 30), entry("b", "2025-03-01T13:00:00Z", 30, "ABANDONMENT")],
      "UTC",
    );

    expect(rows.map((row) => row.type)).toEqual(["progress", "marker"]);
  });

  it("measures each progress row's gain against the previous day's progress", () => {
    const rows = buildProgressHistoryRows(
      [
        entry("a", "2025-03-01T12:00:00Z", 20),
        entry("b", "2025-03-01T18:00:00Z", 30),
        entry("c", "2025-03-04T12:00:00Z", 30, "ABANDONMENT"),
        entry("d", "2025-03-09T12:00:00Z", 45),
      ],
      "UTC",
    );

    expect(rows.flatMap((row) => (row.type === "progress" ? [row.entry.progressSinceLast] : []))).toEqual([30, 15]);
  });

  it("leaves out progress rows at zero", () => {
    const rows = buildProgressHistoryRows(
      [entry("a", "2025-03-01T12:00:00Z", 0), entry("b", "2025-03-02T12:00:00Z", 10)],
      "UTC",
    );

    expect(rows.map((row) => row.id)).toEqual(["b"]);
  });

  it("shows a Restart entry as a Restarted marker row", () => {
    const rows = buildProgressHistoryRows(
      [entry("a", "2025-03-01T12:00:00Z", 60), entry("b", "2025-04-01T12:00:00Z", 0, "RESTART")],
      "UTC",
    );

    expect(rows.at(-1)).toEqual({
      type: "marker",
      kind: "RESTART",
      id: "b",
      createdAt: new Date("2025-04-01T12:00:00Z"),
    });
  });

  const progressSinceLastOf = (rows: ReturnType<typeof buildProgressHistoryRows>): number[] =>
    rows.flatMap((row) => (row.type === "progress" ? [row.entry.progressSinceLast] : []));

  it("measures the first progress row after a Restart from zero", () => {
    const rows = buildProgressHistoryRows(
      [
        entry("a", "2025-03-01T12:00:00Z", 60),
        entry("b", "2025-04-01T12:00:00Z", 0, "RESTART"),
        entry("c", "2025-04-03T12:00:00Z", 10),
      ],
      "UTC",
    );

    expect(progressSinceLastOf(rows)).toEqual([60, 10]);
  });

  it("measures progress logged on the day of a Restart from zero", () => {
    const rows = buildProgressHistoryRows(
      [
        entry("a", "2025-03-01T12:00:00Z", 60),
        entry("b", "2025-04-01T09:00:00Z", 0, "RESTART"),
        entry("c", "2025-04-01T18:00:00Z", 10),
      ],
      "UTC",
    );

    expect(progressSinceLastOf(rows)).toEqual([60, 10]);
  });
});
