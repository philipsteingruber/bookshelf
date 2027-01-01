import type { PrismaClient } from "@/generated/prisma/client";
import type { ReadStatus } from "@/generated/prisma/enums";

import type { AbsPositionUpdate, AbsStatusUpdate, AbsSyncResults } from "./abs-sync-results";
import { extractErrorMessage } from "./calibre-constants";
import { applyProgressUpdates } from "./sync-apply";

export interface AbsApplyErrors {
  statusErrors: string[];
  progressErrors: string[];
  positionErrors: string[];
}

// Writes everything one Audiobookshelf sync run decided. The position is stored
// last, and only for books whose other writes succeeded: once stored it counts
// as unmoved, so storing it after a failure would stop the next run retrying.
export async function applyAbsResults(
  db: PrismaClient,
  results: AbsSyncResults,
  userId: string,
): Promise<AbsApplyErrors> {
  const errors: AbsApplyErrors = { statusErrors: [], progressErrors: [], positionErrors: [] };
  const failedBookIds = new Set<number>();

  for (const update of results.statusUpdates) {
    if (update.newStatus === null) continue;
    const failures = await applyStatusUpdates(db, [update]);
    if (failures.length > 0) failedBookIds.add(update.bookshelfBook.id);
    errors.statusErrors.push(...failures);
  }
  for (const update of results.progressUpdates) {
    // Clearing a DNF needs more progress than Bookshelf has, so progress logged
    // after a failed status update would keep the next run from clearing it.
    if (failedBookIds.has(update.bookshelfBook.id)) {
      errors.progressErrors.push(
        `Did not log progress for "${update.bookshelfBook.title}": its status update failed, retrying next run`,
      );
      continue;
    }
    const failures = await applyProgressUpdates(db, [update], userId);
    if (failures.length > 0) failedBookIds.add(update.bookshelfBook.id);
    errors.progressErrors.push(...failures);
  }
  errors.positionErrors = await applyPositionUpdates(
    db,
    results.positionUpdates.filter((u) => !failedBookIds.has(u.bookshelfBook.id)),
  );
  return errors;
}

// Raw SQL because a Prisma update would also bump updatedAt, which orders the
// "Recently updated" list, and remembering a position is no update to the reader.
async function applyPositionUpdates(db: PrismaClient, positionUpdates: AbsPositionUpdate[]): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newAbsProgress } of positionUpdates) {
    try {
      await db.$executeRaw`UPDATE "Book" SET "absProgress" = ${newAbsProgress} WHERE "id" = ${bookshelfBook.id}`;
    } catch (err) {
      errors.push(`Failed to store the ABS position of "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}

// Writes the Audiobookshelf sync's status updates. Takes the client as a
// parameter so database tests can run it against an in-process Postgres.
// Returns one error string per failed book; the rest still apply.
export async function applyStatusUpdates(db: PrismaClient, statusUpdates: AbsStatusUpdate[]): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newStatus, newStartedAt, newFinishedAt } of statusUpdates) {
    try {
      const data: {
        status?: ReadStatus;
        startedAt?: Date;
        finishedAt?: Date;
      } = {};
      if (newStatus !== null) data.status = newStatus;
      if (newStartedAt !== null) data.startedAt = newStartedAt;
      if (newFinishedAt !== null) data.finishedAt = newFinishedAt;
      await db.book.update({ where: { id: bookshelfBook.id }, data });
    } catch (err) {
      errors.push(`Failed to update "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}
