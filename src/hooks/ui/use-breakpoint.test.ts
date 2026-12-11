import { describe, expect, it } from "vitest";

import { getBreakPointFromWidth } from "./use-breakpoint";

describe("getBreakPointFromWidth", () => {
  it("returns xl-wide for a scaled high-resolution viewport", () => {
    expect(getBreakPointFromWidth(2400)).toBe("xl-wide");
  });

  it("keeps xl just below the xl-wide threshold", () => {
    expect(getBreakPointFromWidth(2299)).toBe("xl");
  });

  it("starts xl-wide at its threshold", () => {
    expect(getBreakPointFromWidth(2300)).toBe("xl-wide");
  });

  it("returns the widest tier for an unscaled high-resolution viewport", () => {
    expect(getBreakPointFromWidth(2560)).toBe("2xl");
  });
});
