import type { PrismaClient } from "@/generated/prisma/client";
import type { ReadStatus } from "@/generated/prisma/enums";

import type { AbsStatusUpdate } from "./abs-sync-results";
import { extractErrorMessage } from "./calibre-constants";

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
