import "dotenv/config";

import { parseArgs } from "node:util";

import prisma from "@/lib/prisma";

import { deriveDnfAt } from "./lib/dnf-at";

/**
 * One-off backfill for ADR 0001: dates DNF books that predate `Book.dnfAt`
 * from their most recent reading-progress entry. DNFs without progress stay undated.
 * Books that already have a dnfAt are never touched. Dry run unless --apply is passed.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { apply: { type: "boolean", default: false } },
  });
  const apply = values.apply ?? false;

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

  const dated = books.map((book) => ({ book, dnfAt: deriveDnfAt(book.readingProgresses) }));
  const toUpdate = dated.filter(
    (entry): entry is { book: (typeof books)[number]; dnfAt: Date } => entry.dnfAt !== null,
  );
  const undated = dated.length - toUpdate.length;

  if (toUpdate.length === 0) {
    console.log(`No undated DNF books with reading progress (${undated} without progress stay undated).`);
    console.log("MAINTENANCE_RESULT: changes=0");
    return;
  }

  const mode = apply ? "APPLYING" : "DRY RUN";
  console.log(`\n=== dnfAt Backfill — ${mode} ===\n`);
  console.log(`Found ${toUpdate.length} undated DNF book(s) to date (${undated} without progress stay undated):\n`);

  for (const { book, dnfAt } of toUpdate) {
    console.log(`  • [${book.id}] ${book.title}: ${dnfAt.toISOString()}`);
  }

  if (!apply) {
    console.log("\nRun with --apply to write changes.");
    console.log(`MAINTENANCE_RESULT: changes=${toUpdate.length}`);
    return;
  }

  let succeeded = 0;
  let failed = 0;

  for (const { book, dnfAt } of toUpdate) {
    try {
      // Re-check the guard in the write so a dnfAt set since the read is never overwritten.
      const result = await prisma.book.updateMany({
        where: { id: book.id, status: "DNF", dnfAt: null },
        data: { dnfAt },
      });
      if (result.count === 1) {
        succeeded++;
      } else {
        console.log(`  - Skipped [${book.id}] "${book.title}": no longer an undated DNF`);
      }
    } catch (err) {
      console.error(
        `  ✗ Failed to update [${book.id}] "${book.title}": ${err instanceof Error ? err.message : String(err)}`,
      );
      failed++;
    }
  }

  console.log(`\nDone. ${succeeded} updated, ${failed} failed.`);
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
