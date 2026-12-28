import { describe, expect, it } from "vitest";

import { toSteamLevel } from "./steam-level";

describe("toSteamLevel", () => {
  it("reads a level stored as text", () => {
    expect(toSteamLevel("4")).toBe(4);
  });

  it("reads a missing value as no level", () => {
    expect(toSteamLevel(null)).toBeNull();
  });

  it.each(["0", "6", "-1"])("reads %s, outside the scale, as no level", (value) => {
    expect(toSteamLevel(value)).toBeNull();
  });

  it.each(["", "3.5", "4 peppers", "steamy"])("reads %j, not a whole number, as no level", (value) => {
    expect(toSteamLevel(value)).toBeNull();
  });
});
