import "dotenv/config";

import prisma from "@/lib/prisma";

import { formatRereadListing, type RereadColumnsRow, selectBooksLosingRereadData } from "./lib/reread-listing";

/**
 * One-off dry run for ADR 0002 (#33): lists every book that has reread data
 * (`previousFinishedAt` or `rereadAt`) which `prisma db push` will drop. Writes nothing.
 *
 * Run this BEFORE `prisma db push`. The columns are already gone from
 * schema.prisma, so the generated client cannot select them; the query is raw
 * SQL against the live table instead, which works for as long as the columns
 * exist in the database.
 */

interface RawRow {
  id: number;
  title: string;
  finishedAt: Date | string | null;
  previousFinishedAt: (Date | string)[] | null;
  rereadAt: Date | string | null;
}

// The pg driver adapter may hand back timestamps (especially inside arrays) as
// strings rather than Dates; normalise both shapes.
const toDate = (value: Date | string): Date => (value instanceof Date ? value : new Date(value));

const toRow = (raw: RawRow): RereadColumnsRow => ({
  id: raw.id,
  title: raw.title,
  finishedAt: raw.finishedAt === null ? null : toDate(raw.finishedAt),
  previousFinishedAt: (raw.previousFinishedAt ?? []).map(toDate),
  rereadAt: raw.rereadAt === null ? null : toDate(raw.rereadAt),
});

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error("Error: DATABASE_URL environment variable is not set");
    process.exit(1);
  }

  let rawRows: RawRow[];
  try {
    rawRows = await prisma.$queryRaw<RawRow[]>`
      SELECT "id", "title", "finishedAt", "previousFinishedAt", "rereadAt"
      FROM "Book"
      ORDER BY "id" ASC
    `;
  } catch (err) {
    console.error(
      "Could not read the reread columns. If `prisma db push` has already run, they are gone and there is nothing to list.",
    );
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  const affected = selectBooksLosingRereadData(rawRows.map(toRow));

  console.log("\n=== Reread data listing (dry run, writes nothing) ===\n");

  if (affected.length === 0) {
    console.log("No books have previousFinishedAt or rereadAt set. Nothing is lost by dropping the columns.");
    return;
  }

  console.log(`${affected.length} book(s) lose reread data when the columns are dropped:\n`);
  for (const line of formatRereadListing(affected)) {
    console.log(`  ${line}`);
  }
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
