import { describe, expect, it } from "vitest";

import { parseSummaryCardFormat, summaryCardPath, summaryCardSize } from "./summary-card-format";

describe("parseSummaryCardFormat", () => {
  it("defaults to square when no format is given", () => {
    expect(parseSummaryCardFormat(null)).toBe("square");
  });

  it("accepts portrait", () => {
    expect(parseSummaryCardFormat("portrait")).toBe("portrait");
  });

  it("accepts square when it is given explicitly", () => {
    expect(parseSummaryCardFormat("square")).toBe("square");
  });

  it("rejects a format it does not know", () => {
    expect(parseSummaryCardFormat("landscape")).toBeNull();
  });

  it("rejects an empty format", () => {
    expect(parseSummaryCardFormat("")).toBeNull();
  });

  it("rejects a format in a different case", () => {
    expect(parseSummaryCardFormat("Portrait")).toBeNull();
  });
});

describe("summaryCardPath", () => {
  it("keeps the square card at the year's plain card path", () => {
    expect(summaryCardPath(2025, "square")).toBe("/api/year-in-review/2025/summary-card");
  });

  it("asks for the portrait card with a format query", () => {
    expect(summaryCardPath(2025, "portrait")).toBe("/api/year-in-review/2025/summary-card?format=portrait");
  });

  it("builds a path the parser reads back as the same format", () => {
    const format = new URL(summaryCardPath(2025, "portrait"), "https://bookshelf.test").searchParams.get("format");

    expect(parseSummaryCardFormat(format)).toBe("portrait");
  });
});

describe("summaryCardSize", () => {
  it("renders the square card as a square", () => {
    expect(summaryCardSize("square")).toEqual({ width: 1080, height: 1080 });
  });

  it("renders the portrait card at a nine by sixteen ratio", () => {
    const { width, height } = summaryCardSize("portrait");

    expect(width * 16).toBe(height * 9);
  });
});
