import { describe, expect, it } from "vitest";

import { latestRestartAt } from "./progress-kind";

describe("latestRestartAt", () => {
  it("returns null when the book has no Restart entry", () => {
    const entries = [
      { kind: "PROGRESS" as const, createdAt: new Date("2026-08-01") },
      { kind: "ABANDONMENT" as const, createdAt: new Date("2026-08-02") },
    ];

    expect(latestRestartAt(entries)).toBeNull();
  });

  it("returns the date of the newest Restart entry", () => {
    const entries = [
      { kind: "RESTART" as const, createdAt: new Date("2026-09-01") },
      { kind: "RESTART" as const, createdAt: new Date("2026-03-01") },
    ];

    expect(latestRestartAt(entries)).toEqual(new Date("2026-09-01"));
  });

  it("ignores entries of other kinds newer than the latest Restart", () => {
    const entries = [
      { kind: "RESTART" as const, createdAt: new Date("2026-03-01") },
      { kind: "PROGRESS" as const, createdAt: new Date("2026-04-01") },
    ];

    expect(latestRestartAt(entries)).toEqual(new Date("2026-03-01"));
  });
});
