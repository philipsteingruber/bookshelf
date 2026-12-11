/**
 * Confirms a deployment serves CSS with every Theme in it.
 * Usage: pnpm check:deploy <deployment-url>
 * Set VERCEL_AUTOMATION_BYPASS_SECRET to reach a deployment behind Vercel Deployment Protection.
 * Exits 0 when the CSS is complete, 1 when it is not, 2 when the deployment could not be read.
 */
import { DEFAULT_THEME, THEMES } from "../src/lib/theme/themes";
import { findDeployCssProblems, findStylesheetUrls } from "./lib/deploy-css";

const pageUrl = process.argv[2];
if (!pageUrl) {
  console.error("Usage: pnpm check:deploy <deployment-url>");
  process.exit(2);
}

const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const headers: Record<string, string> = bypassSecret ? { "x-vercel-protection-bypass": bypassSecret } : {};

const fetchText = async (url: string): Promise<string> => {
  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error(`GET ${url} returned ${response.status}`);
  }
  // Deployment Protection redirects to vercel.com/login, which is a Next.js app with its own
  // stylesheets: reading it would report every Theme missing instead of the real cause.
  const landedOn = new URL(response.url).origin;
  if (landedOn !== new URL(url).origin) {
    throw new Error(
      `GET ${url} redirected to ${landedOn}, a protection or login page. Is VERCEL_AUTOMATION_BYPASS_SECRET set and current?`,
    );
  }
  return response.text();
};

const main = async (): Promise<number> => {
  let stylesheetUrls: string[];
  let css: string;
  try {
    const html = await fetchText(pageUrl);
    stylesheetUrls = findStylesheetUrls(html, pageUrl);
    if (stylesheetUrls.length === 0) {
      console.error(
        `No /_next/static stylesheet linked from ${pageUrl}. A protection or login page is the usual cause: is VERCEL_AUTOMATION_BYPASS_SECRET set?`,
      );
      return 2;
    }
    css = (await Promise.all(stylesheetUrls.map(fetchText))).join("\n");
  } catch (error) {
    console.error(`Could not read ${pageUrl}: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }

  const problems = findDeployCssProblems(
    css,
    THEMES.map((theme) => theme.id),
    DEFAULT_THEME,
  );
  if (problems.length > 0) {
    console.log(`FAIL: ${pageUrl} serves incomplete CSS (${stylesheetUrls.length} stylesheets).`);
    for (const problem of problems) console.log(`- ${problem}`);
    console.log("A restored build cache is the likely cause: redeploy without the build cache.");
    return 1;
  }

  console.log(`OK: ${pageUrl} serves CSS for all ${THEMES.length} Themes.`);
  return 0;
};

main().then((code) => process.exit(code));
