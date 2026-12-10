import { describe, expect, it } from "vitest";

import { truncateNames } from "./named-list";

describe("truncateNames", () => {
  it("names every entry when the list fits the limit", () => {
    expect(truncateNames(["Discworld", "Earthsea"], 2)).toEqual({ named: ["Discworld", "Earthsea"] });
  });

  it("sums up the entries beyond the limit as more", () => {
    expect(truncateNames(["Discworld", "Earthsea", "Imperial Radch", "The Expanse"], 1)).toEqual({
      named: ["Discworld"],
      more: "+3 more",
    });
  });
});
