import "dotenv/config";

import { parseArgs } from "node:util";

import prisma from "@/lib/prisma";

import { cleanupStaleStatusDates } from "./lib/stale-status-dates";

/**
 * One-off cleanup for #26: finishedAt only exists while a book is READ, and dnfAt
 * only while it is DNF (ADR 0001). Lists every book with a stale date, then clears
 * them. Dry run unless --apply is passed.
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
    where: {
      OR: [
        { status: { not: "READ" }, finishedAt: { not: null } },
        { status: { not: "DNF" }, dnfAt: { not: null } },
      ],
    },
    select: { id: true, title: true, status: true, finishedAt: true, dnfAt: true },
    orderBy: { id: "asc" },
  });

  await cleanupStaleStatusDates({
    books,
    apply: values.apply ?? false,
    log: (line) => console.log(line),
    // Each write re-checks the status, so a book whose status changed since the read keeps its date.
    clearFinishedAt: async (ids) => {
      const { count } = await prisma.book.updateMany({
        where: { id: { in: ids }, status: { not: "READ" } },
        data: { finishedAt: null },
      });
      return count;
    },
    clearDnfAt: async (ids) => {
      const { count } = await prisma.book.updateMany({
        where: { id: { in: ids }, status: { not: "DNF" } },
        data: { dnfAt: null },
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
