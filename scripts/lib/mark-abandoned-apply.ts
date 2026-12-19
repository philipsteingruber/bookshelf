import type { PrismaClient } from "@/generated/prisma/client";
import { abandonmentEntry, type AbandonedBook } from "@/lib/reading/abandonment";
import { RESET_ERASED_WHERE } from "@/lib/reading/progress-kind";

export interface AbandonmentTargets {
  dnfTargets: AbandonedBook[];
  resetTargets: { id: number }[];
}

// Writes the mark-abandoned script's DNF and reset changes. Takes the client as a parameter so database
// tests can run it against an in-process Postgres and compare it with the book router.
export async function applyAbandonments(
  db: PrismaClient,
  { dnfTargets, resetTargets }: AbandonmentTargets,
  markedAt: Date,
): Promise<void> {
  if (dnfTargets.length > 0) {
    // Every target is READING, so each one is newly abandoned: it gets an Abandonment entry carrying its
    // progress, dated to this run because there is no earlier abandonment date to use (ADR 0006).
    await db.$transaction([
      db.readingProgress.createMany({
        data: dnfTargets.map((target) => abandonmentEntry(target, markedAt)),
      }),
      db.book.updateMany({
        where: { id: { in: dnfTargets.map((target) => target.id) } },
        data: { status: "DNF" },
      }),
    ]);
  }
  if (resetTargets.length > 0) {
    const resetIds = resetTargets.map((target) => target.id);
    // Mirrors updateReadingStatus's TO_READ branch in src/trpc/routers/book.ts: wipe all logged progress and
    // Restarts (Abandonments stay in their years, ADR 0006) and clear the READING-specific timestamps, so a
    // barely-started book goes back to looking untouched rather than sitting as a negative DNF signal for the
    // recommendation engine (see docs/kb/bookshelf.md's "Known accepted tradeoff").
    await db.$transaction([
      db.readingProgress.deleteMany({ where: { bookId: { in: resetIds }, ...RESET_ERASED_WHERE } }),
      db.book.updateMany({
        where: { id: { in: resetIds } },
        data: { status: "TO_READ", progress: 0, startedAt: null, finishedAt: null, resetAt: markedAt },
      }),
    ]);
  }
}
