import "dotenv/config";

import { parseArgs } from "node:util";

import prisma from "@/lib/prisma";

import { backfillDnfAt } from "./lib/dnf-at";

/**
 * One-off backfill for ADR 0001: dates DNF books that predate `Book.dnfAt`
 * from their most recent reading-progress entry. DNFs without progress stay undated.
 * Books that already have a dnfAt are never touched. Dry run unless --apply is passed.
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
    where: { status: "DNF", dnfAt: null },
    select: {
      id: true,
      title: true,
      readingProgresses: { select: { createdAt: true } },
    },
    orderBy: { id: "asc" },
  });

  await backfillDnfAt({
    books,
    apply: values.apply ?? false,
    log: (line) => console.log(line),
    logError: (line) => console.error(line),
    // Re-check the guard in the write so a dnfAt set since the read is never overwritten.
    setDnfAt: async (id, dnfAt) => {
      const { count } = await prisma.book.updateMany({
        where: { id, status: "DNF", dnfAt: null },
        data: { dnfAt },
      });
      return count === 1;
    },
  });
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
