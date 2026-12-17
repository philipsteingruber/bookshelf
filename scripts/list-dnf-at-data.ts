import "dotenv/config";

import type { ReadStatus } from "@/generated/prisma/enums";
import prisma from "@/lib/prisma";

import { type DnfAtRow, formatDnfAtListing, selectDnfAtWithoutAbandonment } from "./lib/dnf-at-listing";

/**
 * One-off dry run for #116: lists every book whose `dnfAt` has no Abandonment entry at that date, so the
 * abandonment date is lost when `prisma db push` drops the column. Writes nothing. DNF books listed here are
 * what `pnpm backfill:abandonments --apply` records; run it before the push to keep them.
 *
 * Run this BEFORE `prisma db push`. The column is already gone from schema.prisma, so the generated client
 * cannot select it; the query is raw SQL against the live table instead, which works for as long as the
 * column exists in the database.
 */

interface RawRow {
  id: number;
  title: string;
  status: ReadStatus;
  dnfAt: Date | string;
  abandonmentDates: (Date | string)[] | null;
}

// The pg driver adapter may hand back timestamps (especially inside arrays) as
// strings rather than Dates; normalise both shapes.
const toDate = (value: Date | string): Date => (value instanceof Date ? value : new Date(value));

const toRow = (raw: RawRow): DnfAtRow => ({
  id: raw.id,
  title: raw.title,
  status: raw.status,
  dnfAt: toDate(raw.dnfAt),
  abandonmentDates: (raw.abandonmentDates ?? []).map(toDate),
});

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error("Error: DATABASE_URL environment variable is not set");
    process.exit(1);
  }

  let rawRows: RawRow[];
  try {
    rawRows = await prisma.$queryRaw<RawRow[]>`
      SELECT b."id", b."title", b."status"::text AS "status", b."dnfAt",
        ARRAY_REMOVE(ARRAY_AGG(rp."createdAt"), NULL) AS "abandonmentDates"
      FROM "Book" b
      LEFT JOIN "ReadingProgress" rp ON rp."bookId" = b."id" AND rp."kind" = 'ABANDONMENT'
      WHERE b."dnfAt" IS NOT NULL
      GROUP BY b."id"
      ORDER BY b."id" ASC
    `;
  } catch (err) {
    console.error(
      "Could not read the dnfAt column. If `prisma db push` has already run, it is gone and there is nothing to list.",
    );
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  const affected = selectDnfAtWithoutAbandonment(rawRows.map(toRow));

  console.log("\n=== dnfAt listing (dry run, writes nothing) ===\n");

  if (affected.length === 0) {
    console.log("Every dnfAt has a matching Abandonment entry. Nothing is lost by dropping the column.");
    return;
  }

  console.log(`${affected.length} book(s) have a dnfAt with no Abandonment entry at that date:\n`);
  for (const line of formatDnfAtListing(affected)) {
    console.log(`  ${line}`);
  }
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
