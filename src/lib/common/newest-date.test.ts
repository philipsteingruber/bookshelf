import { describe, expect, it } from "vitest";

import { newestDate } from "./newest-date";

describe("newestDate", () => {
  it("returns the newest of the given dates", () => {
    expect(newestDate(new Date("2026-03-01"), new Date("2026-09-01"), new Date("2026-05-01"))).toEqual(
      new Date("2026-09-01"),
    );
  });

  it("skips missing dates", () => {
    expect(newestDate(null, new Date("2026-03-01"), undefined)).toEqual(new Date("2026-03-01"));
  });

  it("returns null when every date is missing", () => {
    expect(newestDate(null, undefined)).toBeNull();
  });
});
