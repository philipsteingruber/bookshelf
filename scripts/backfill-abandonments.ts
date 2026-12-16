import "dotenv/config";

import { parseArgs } from "node:util";

import prisma from "@/lib/prisma";

import { backfillAbandonments } from "./lib/abandonment-backfill";

/**
 * One-off backfill for ADR 0006: gives every DNF book with a `dnfAt` one Abandonment entry dated to it.
 * Books resumed before the change have no abandonment date left and stay without one.
 * Dry run unless --apply is passed. Needs the `ReadingProgress.kind` column (`prisma db push`) first.
 *
 * Run it BEFORE the `prisma db push` that drops `Book.dnfAt` (#116): the column is already gone from
 * schema.prisma, so the generated client cannot select it; the reads are raw SQL against the live table
 * instead, which work for as long as the column exists in the database.
 */

interface RawCandidate {
  id: number;
  title: string;
  userId: string;
  progress: number;
  dnfAt: Date | string;
  abandonmentDates: (Date | string)[] | null;
}

// The pg driver adapter may hand back timestamps (especially inside arrays) as
// strings rather than Dates; normalise both shapes.
const toDate = (value: Date | string): Date => (value instanceof Date ? value : new Date(value));

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { apply: { type: "boolean", default: false } },
  });

  if (!process.env.DATABASE_URL) {
    console.error("Error: DATABASE_URL environment variable is not set");
    process.exit(1);
  }

  let rawBooks: RawCandidate[];
  try {
    rawBooks = await prisma.$queryRaw<RawCandidate[]>`
      SELECT b."id", b."title", b."userId", b."progress", b."dnfAt",
        ARRAY_REMOVE(ARRAY_AGG(rp."createdAt"), NULL) AS "abandonmentDates"
      FROM "Book" b
      LEFT JOIN "ReadingProgress" rp ON rp."bookId" = b."id" AND rp."kind" = 'ABANDONMENT'
      WHERE b."status" = 'DNF' AND b."dnfAt" IS NOT NULL
      GROUP BY b."id"
      ORDER BY b."id" ASC
    `;
  } catch (err) {
    console.error(
      "Could not read the dnfAt column. If `prisma db push` has already dropped it, there is nothing left to backfill.",
    );
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
    return;
  }

  const userIds = new Map(rawBooks.map((book) => [book.id, book.userId]));

  const { failed } = await backfillAbandonments({
    books: rawBooks.map((raw) => ({
      id: raw.id,
      title: raw.title,
      progress: Number(raw.progress),
      dnfAt: toDate(raw.dnfAt),
      abandonmentDates: (raw.abandonmentDates ?? []).map(toDate),
    })),
    apply: values.apply ?? false,
    log: (line) => console.log(line),
    logError: (line) => console.error(line),
    // Re-check in the write that the book is still DNF at that date and has no entry there yet.
    recordAbandonment: async ({ id, progress, dnfAt }) => {
      const userId = userIds.get(id);
      if (!userId) return false;
      return prisma.$transaction(async (tx) => {
        const [{ stillDnf }] = await tx.$queryRaw<{ stillDnf: bigint }[]>`
          SELECT COUNT(*) AS "stillDnf" FROM "Book" WHERE "id" = ${id} AND "status" = 'DNF' AND "dnfAt" = ${dnfAt}
        `;
        const existing = await tx.readingProgress.count({
          where: { bookId: id, kind: "ABANDONMENT", createdAt: dnfAt },
        });
        if (Number(stillDnf) === 0 || existing > 0) return false;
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
