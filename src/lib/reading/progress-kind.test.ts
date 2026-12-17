import { describe, expect, it } from "vitest";

import { currentAttemptReadingRows, latestMarkerDate } from "./progress-kind";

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

describe("latestMarkerDate", () => {
  const earlier = new Date("2026-03-01");
  const later = new Date("2026-09-01");

  it("returns null when the book has no marker of the kind", () => {
    const entries = [
      { kind: "PROGRESS" as const, createdAt: earlier },
      { kind: "ABANDONMENT" as const, createdAt: later },
    ];

    expect(latestMarkerDate(entries, "RESTART")).toBeNull();
  });

  it("returns the date of the newest marker of the kind", () => {
    const entries = [
      { kind: "ABANDONMENT" as const, createdAt: later },
      { kind: "ABANDONMENT" as const, createdAt: earlier },
    ];

    expect(latestMarkerDate(entries, "ABANDONMENT")).toEqual(later);
  });

  it("ignores logged progress newer than the latest marker of the kind", () => {
    const entries = [
      { kind: "RESTART" as const, createdAt: earlier },
      { kind: "PROGRESS" as const, createdAt: later },
    ];

    expect(latestMarkerDate(entries, "RESTART")).toEqual(earlier);
  });

  it("ignores markers of another kind newer than the latest marker of the kind", () => {
    const entries = [
      { kind: "ABANDONMENT" as const, createdAt: earlier },
      { kind: "RESTART" as const, createdAt: later },
    ];

    expect(latestMarkerDate(entries, "ABANDONMENT")).toEqual(earlier);
  });
});
