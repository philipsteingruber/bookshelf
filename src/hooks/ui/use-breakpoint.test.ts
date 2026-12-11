import { describe, expect, it } from "vitest";

import { getBreakPointFromWidth } from "./use-breakpoint";

describe("getBreakPointFromWidth", () => {
  it("returns xl-wide for a scaled high-resolution viewport", () => {
    expect(getBreakPointFromWidth(2400)).toBe("xl-wide");
  });

  it("keeps xl for a viewport too narrow to fit three Recently finished cards", () => {
    expect(getBreakPointFromWidth(2286)).toBe("xl");
  });

  it("returns the widest tier for an unscaled high-resolution viewport", () => {
    expect(getBreakPointFromWidth(2560)).toBe("2xl");
  });
});
