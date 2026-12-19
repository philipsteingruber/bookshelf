import { execFileSync } from "node:child_process";
import path from "node:path";

import type { TestProject } from "vitest/node";

// Global setup for the `db` project: turn prisma/schema.prisma into SQL once per
// run and hand it to every test file, which loads it into its own database.
// `prisma migrate diff` takes over a second, too slow to repeat per file, and it
// needs no database connection.
export default function setup(project: TestProject): void {
  const prisma = path.join(import.meta.dirname, "node_modules", ".bin", "prisma");
  const sql = execFileSync(
    prisma,
    ["migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script"],
    { cwd: import.meta.dirname, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  project.provide("schemaSql", sql);
}

declare module "vitest" {
  export interface ProvidedContext {
    schemaSql: string;
  }
}
