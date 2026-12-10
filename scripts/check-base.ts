/**
 * Confirms HEAD contains a base ref, after fetching origin.
 * Usage: pnpm check:base [ref]   (default: origin/master)
 * Exits 0 when HEAD contains the ref, 1 when it does not, 2 on a git error.
 */
import { execFileSync, spawnSync } from "node:child_process";

const ref = process.argv[2] ?? "origin/master";

try {
  execFileSync("git", ["fetch", "origin", "--quiet"], { stdio: "inherit" });
} catch (error) {
  console.error(`git fetch origin failed: ${String(error)}`);
  process.exit(2);
}

const result = spawnSync("git", ["merge-base", "--is-ancestor", ref, "HEAD"], {
  encoding: "utf-8",
});

if (result.status === 0) {
  console.log(`OK: HEAD contains ${ref}.`);
  process.exit(0);
}

if (result.status === 1) {
  console.log(`STALE: HEAD does not contain ${ref}.`);
  process.exit(1);
}

console.error(`git merge-base failed for ${ref}: ${result.stderr.trim()}`);
process.exit(2);
