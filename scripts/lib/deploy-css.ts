/**
 * Pure checks behind `pnpm check:deploy`: does a deployment serve a stylesheet that carries every
 * Theme? A build that restores a stale cache can ship CSS from before a Theme existed, which only
 * shows when someone switches Themes in production.
 */

const STYLESHEET_HREF = /href="(\/_next\/static\/[^"]+\.css)"/g;

/** Absolute URLs of the Next.js stylesheets a page links to, each listed once. */
export const findStylesheetUrls = (html: string, pageUrl: string): string[] => {
  const hrefs = new Set<string>();
  for (const match of html.matchAll(STYLESHEET_HREF)) {
    hrefs.add(new URL(match[1], pageUrl).toString());
  }
  return [...hrefs];
};

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Problems with a deployment's combined CSS, as readable sentences; empty when it is fine.
 * The default Theme lives in the plain `:root` rules, so only the others need a selector.
 */
export const findDeployCssProblems = (css: string, themeIds: readonly string[], defaultThemeId: string): string[] => {
  const problems: string[] = [];

  for (const id of themeIds) {
    if (id === defaultThemeId) continue;
    // Minifiers drop the quotes around the attribute value, so accept both forms.
    const selector = new RegExp(`\\[data-theme=(["']?)${escapeRegExp(id)}\\1\\]`);
    if (!selector.test(css)) {
      problems.push(`No [data-theme="${id}"] selector: the ${id} Theme would not apply.`);
    }
  }

  if (!css.includes("--success")) {
    problems.push("No --success token: the stylesheet predates the Theme tokens.");
  }

  return problems;
};
