import type { Book, Prisma, PrismaClient } from "@/generated/prisma/client";

import { syncBookAuthors } from "./author-utils";
import { cleanupOrphanedSeries } from "./series-utils";

/**
 * Creates a book and links its credited authors. The book row (with its
 * cached author/authorSort strings) and the BookAuthor rows commit together
 * or not at all.
 */
export async function createBookWithAuthors(
  db: PrismaClient,
  data: Prisma.BookUncheckedCreateInput,
  authorNames: string[],
  userId: string,
): Promise<Book> {
  return db.$transaction(async (tx) => {
    const book = await tx.book.create({ data });
    await syncBookAuthors(tx, authorNames, book.id, userId);
    return book;
  });
}

/**
 * Updates a book and, in the same transaction, relinks its credited authors
 * (when `authorNames` is given) and deletes `orphanedSeriesId` if no book
 * remains in it.
 */
export async function updateBookWithAuthors(
  db: PrismaClient,
  bookId: number,
  data: Prisma.BookUncheckedUpdateInput,
  options: { authorNames: string[] | null; userId: string; orphanedSeriesId: string | null },
): Promise<Book> {
  return db.$transaction(async (tx) => {
    const book = await tx.book.update({ where: { id: bookId }, data });
    if (options.authorNames !== null) {
      await syncBookAuthors(tx, options.authorNames, bookId, options.userId);
    }
    if (options.orphanedSeriesId) {
      await cleanupOrphanedSeries(tx, options.orphanedSeriesId);
    }
    return book;
  });
}
