import { beforeEach, describe, expect, it } from "vitest";

import { resolveTheme, THEME_PRE_PAINT_SCRIPT, THEME_STORAGE_KEY } from "./themes";

describe("resolveTheme", () => {
  it("keeps a registered Theme", () => {
    expect(resolveTheme("paper-ink")).toBe("paper-ink");
  });

  it("falls back to Classic for an unrecognised value", () => {
    expect(resolveTheme("retired-theme")).toBe("classic");
  });

  it("falls back to Classic for a missing value", () => {
    expect(resolveTheme(null)).toBe("classic");
  });
});

describe("THEME_PRE_PAINT_SCRIPT", () => {
  const runScript = (): void => {
    // Runs the exact string the root layout inlines into <head>.
    new Function(THEME_PRE_PAINT_SCRIPT)();
  };

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  it("applies a stored registered Theme to the root element", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "paper-ink");

    runScript();

    expect(document.documentElement).toHaveAttribute("data-theme", "paper-ink");
  });

  it("applies Classic when the stored Theme is no longer offered", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "retired-theme");

    runScript();

    expect(document.documentElement).toHaveAttribute("data-theme", "classic");
  });

  it("applies Classic when no Theme is stored", () => {
    runScript();

    expect(document.documentElement).toHaveAttribute("data-theme", "classic");
  });
});
