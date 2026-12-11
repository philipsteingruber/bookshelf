import { describe, expect, it } from "vitest";

import { findDeployCssProblems, findStylesheetUrls } from "./deploy-css";

describe("findStylesheetUrls", () => {
  it("resolves every Next.js stylesheet link against the page URL", () => {
    const html =
      '<link rel="stylesheet" href="/_next/static/chunks/a.css" data-precedence="next"/>' +
      '<link rel="stylesheet" href="/_next/static/chunks/b.css"/>';

    expect(findStylesheetUrls(html, "https://example.vercel.app/")).toEqual([
      "https://example.vercel.app/_next/static/chunks/a.css",
      "https://example.vercel.app/_next/static/chunks/b.css",
    ]);
  });

  it("lists a stylesheet linked twice only once", () => {
    const html =
      '<link rel="stylesheet" href="/_next/static/chunks/a.css"/>' +
      '<link rel="preload" as="style" href="/_next/static/chunks/a.css"/>';

    expect(findStylesheetUrls(html, "https://example.vercel.app/")).toHaveLength(1);
  });

  it("ignores links that are not Next.js static stylesheets", () => {
    const html =
      '<script src="/_next/static/chunks/main.js"></script>' +
      '<link rel="stylesheet" href="https://fonts.example.com/font.css"/>';

    expect(findStylesheetUrls(html, "https://example.vercel.app/")).toEqual([]);
  });
});

describe("findDeployCssProblems", () => {
  const themeIds = ["classic", "paper-ink", "library-green"] as const;
  const fullCss =
    ":root{--success:green}:root[data-theme=paper-ink]{--primary:black}" +
    ':root[data-theme="library-green"]{--primary:green}';

  it("reports nothing for a stylesheet carrying every Theme", () => {
    expect(findDeployCssProblems(fullCss, themeIds, "classic")).toEqual([]);
  });

  it("reports a non-default Theme whose selector is missing", () => {
    const css = ":root{--success:green}:root[data-theme=paper-ink]{--primary:black}";

    expect(findDeployCssProblems(css, themeIds, "classic")).toEqual([
      'No [data-theme="library-green"] selector: the library-green Theme would not apply.',
    ]);
  });

  it("does not require a selector for the default Theme", () => {
    expect(findDeployCssProblems(fullCss, themeIds, "classic")).not.toContainEqual(expect.stringContaining("classic"));
  });

  it("does not mistake a Theme whose id is a prefix of another for present", () => {
    const css = ":root{--success:green}:root[data-theme=paper-ink-old]{}:root[data-theme=library-green]{}";

    expect(findDeployCssProblems(css, themeIds, "classic")).toEqual([
      'No [data-theme="paper-ink"] selector: the paper-ink Theme would not apply.',
    ]);
  });

  it("reports the success token missing, the sign of a stylesheet built before the Theme tokens", () => {
    const css = ":root[data-theme=paper-ink]{}:root[data-theme=library-green]{}";

    expect(findDeployCssProblems(css, themeIds, "classic")).toEqual([
      "No --success token: the stylesheet predates the Theme tokens.",
    ]);
  });
});
