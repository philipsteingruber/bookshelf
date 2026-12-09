import "dotenv/config";

import { parseArgs } from "node:util";

import prisma from "@/lib/prisma";

import { deriveAbandonedAt } from "./lib/abandoned-at";

/**
 * One-off backfill for ADR 0001: dates DNF books that predate `Book.abandonedAt`
 * from their last reading-progress entry. DNFs without progress stay undated.
 * Books that already have an abandonedAt are never touched.
 */
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { apply: { type: "boolean", default: false } },
  });
  const apply = values.apply ?? false;

  const books = await prisma.book.findMany({
    where: { status: "DNF", abandonedAt: null },
    select: {
      id: true,
      title: true,
      author: true,
      readingProgresses: { select: { createdAt: true } },
    },
  });

  const dated = books.map((book) => ({ book, abandonedAt: deriveAbandonedAt(book.readingProgresses) }));
  const toUpdate = dated.filter(
    (entry): entry is { book: (typeof books)[number]; abandonedAt: Date } => entry.abandonedAt !== null,
  );
  const undated = dated.length - toUpdate.length;

  if (toUpdate.length === 0) {
    console.log(`No undated DNF books with reading progress (${undated} without progress stay undated).`);
    console.log("MAINTENANCE_RESULT: changes=0");
    return;
  }

  const mode = apply ? "APPLYING" : "DRY RUN";
  console.log(`\n=== abandonedAt Backfill — ${mode} ===\n`);
  console.log(`Found ${toUpdate.length} undated DNF book(s) to date (${undated} without progress stay undated):\n`);

  for (const { book, abandonedAt } of toUpdate) {
    console.log(`  • [${book.id}] ${book.title} — ${book.author}: ${abandonedAt.toISOString()}`);
  }

  if (!apply) {
    console.log("\nRun with --apply to write changes.");
    console.log(`MAINTENANCE_RESULT: changes=${toUpdate.length}`);
    return;
  }

  let succeeded = 0;
  let failed = 0;

  for (const { book, abandonedAt } of toUpdate) {
    try {
      await prisma.book.update({ where: { id: book.id }, data: { abandonedAt } });
      succeeded++;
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
