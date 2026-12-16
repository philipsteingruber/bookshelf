import "dotenv/config";

import { parseArgs } from "node:util";

import prisma from "@/lib/prisma";

import { backfillAbandonments } from "./lib/abandonment-backfill";

/**
 * One-off backfill for ADR 0006: gives every DNF book with a `dnfAt` one Abandonment entry dated to it.
 * Books resumed before the change have no abandonment date left and stay without one.
 * Dry run unless --apply is passed. Needs the `ReadingProgress.kind` column (`prisma db push`) first.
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
    where: { status: "DNF", dnfAt: { not: null } },
    select: {
      id: true,
      title: true,
      userId: true,
      progress: true,
      dnfAt: true,
      readingProgresses: { where: { kind: "ABANDONMENT" }, select: { createdAt: true } },
    },
    orderBy: { id: "asc" },
  });

  const userIds = new Map(books.map((book) => [book.id, book.userId]));

  const { failed } = await backfillAbandonments({
    books: books.flatMap(({ id, title, progress, dnfAt, readingProgresses }) =>
      dnfAt
        ? [{ id, title, progress, dnfAt, abandonmentDates: readingProgresses.map((entry) => entry.createdAt) }]
        : [],
    ),
    apply: values.apply ?? false,
    log: (line) => console.log(line),
    logError: (line) => console.error(line),
    // Re-check in the write that the book is still DNF at that date and has no entry there yet.
    recordAbandonment: async ({ id, progress, dnfAt }) => {
      const userId = userIds.get(id);
      if (!userId) return false;
      return prisma.$transaction(async (tx) => {
        const stillDnf = await tx.book.count({ where: { id, status: "DNF", dnfAt } });
        const existing = await tx.readingProgress.count({
          where: { bookId: id, kind: "ABANDONMENT", createdAt: dnfAt },
        });
        if (stillDnf === 0 || existing > 0) return false;
        await tx.readingProgress.create({
          data: { bookId: id, userId, progress, kind: "ABANDONMENT", createdAt: dnfAt },
        });
        return true;
      });
    },
  });

  // exitCode rather than exit(), so the finally below still disconnects Prisma
  if (failed > 0) process.exitCode = 1;
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
