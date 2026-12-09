import "dotenv/config";

import { parseArgs } from "node:util";

import prisma from "@/lib/prisma";

import { cleanupStaleFinishedAt } from "./lib/stale-finished-at";

/**
 * One-off cleanup for #26: finishedAt only exists while a book is READ.
 * Clears finishedAt on every non-READ book that still has one.
 * Dry run by default; pass --apply to write.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { apply: { type: "boolean", default: false } },
  });

  const books = await prisma.book.findMany({
    where: { status: { not: "READ" }, finishedAt: { not: null } },
    select: { id: true, title: true, author: true, status: true, finishedAt: true },
    orderBy: { id: "asc" },
  });

  await cleanupStaleFinishedAt({
    books,
    apply: values.apply ?? false,
    log: (line) => console.log(line),
    clearFinishedAt: async (ids) => {
      // Re-check the status so a book marked READ since the read keeps its date.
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
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
