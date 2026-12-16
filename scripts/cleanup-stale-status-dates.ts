import "dotenv/config";

import { parseArgs } from "node:util";

import prisma from "@/lib/prisma";

import { cleanupStaleStatusDates } from "./lib/stale-status-dates";

/**
 * One-off cleanup for #26: finishedAt only exists while a book is READ. Lists every
 * book with a stale finishedAt, then clears them. Dry run unless --apply is passed.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { apply: { type: "boolean", default: false } },
  });

  if (!process.env.DATABASE_URL) {
    console.error("Error: DATABASE_URL environment variable is not set");
    process.exit(1);
  }

  const books = await prisma.book.findMany({
    where: { status: { not: "READ" }, finishedAt: { not: null } },
    select: { id: true, title: true, status: true, finishedAt: true },
    orderBy: { id: "asc" },
  });

  await cleanupStaleStatusDates({
    books,
    apply: values.apply ?? false,
    log: (line) => console.log(line),
    // The write re-checks the status, so a book whose status changed since the read keeps its date.
    clearFinishedAt: async (ids) => {
      const { count } = await prisma.book.updateMany({
        where: { id: { in: ids }, status: { not: "READ" } },
        data: { finishedAt: null },
      });
      return count;
    },
  });
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
