import { execFileSync } from "node:child_process";
import path from "node:path";

import type { TestProject } from "vitest/node";

// Global setup for the `db` project: turn prisma/schema.prisma into SQL once per
// run and hand it to every test file, which loads it into its own database.
// `prisma migrate diff` takes over a second, too slow to repeat per file, and it
// needs no database connection.
export default function setup(project: TestProject): void {
  // Run Prisma's JS entry through Node: Windows can't execute the shell script in node_modules/.bin.
  const prisma = path.join(import.meta.dirname, "node_modules", "prisma", "build", "index.js");
  const sql = execFileSync(
    process.execPath,
    [prisma, "migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script"],
    {
      cwd: import.meta.dirname,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
      // Without a datasource URL, migrate diff prints nothing and still exits 0
      // (a worktree has no environment file). It never connects, so any
      // well-formed URL will do.
      env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://unused@127.0.0.1:1/unused" },
    },
  );
  if (!sql.includes("CREATE TABLE")) {
    throw new Error("prisma migrate diff returned no schema SQL; the db test project can't build its databases");
  }
  project.provide("schemaSql", sql);
}

declare module "vitest" {
  export interface ProvidedContext {
    schemaSql: string;
  }
}
