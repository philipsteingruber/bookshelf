import type { PrismaClient } from "@/generated/prisma/client";

import { extractErrorMessage } from "./calibre-constants";

// What both syncs' progress updates have in common: the book and the progress
// Calibre or Audiobookshelf reports for it.
export interface ProgressWrite {
  bookshelfBook: { id: number; title: string };
  newProgress: number;
}

// Logs a progress entry and moves the book's own progress to it, in one
// transaction per book so neither is written without the other. Takes the
// client as a parameter so database tests can run it against an in-process
// Postgres. Returns one error string per failed book; the rest still apply.
export async function applyProgressUpdates(
  db: PrismaClient,
  progressUpdates: ProgressWrite[],
  userId: string,
): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newProgress } of progressUpdates) {
    try {
      await db.$transaction(async (tx) => {
        await tx.readingProgress.create({
          data: { userId, bookId: bookshelfBook.id, progress: newProgress },
        });
        await tx.book.update({ where: { id: bookshelfBook.id }, data: { progress: newProgress } });
      });
    } catch (err) {
      errors.push(`Failed to log progress for "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}
