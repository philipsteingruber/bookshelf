import { describe, expect, it } from "vitest";

import { latestMarkerDate } from "./progress-kind";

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
