import type { TransactionClient } from "@/generated/prisma/internal/prismaNamespace";

/**
 * Replaces a book's Genre links with exactly `names`. Each Genre is upserted
 * by name within `userId`, and only those ids are linked, so a book can never
 * be linked to another user's Genre (and so never made private by another
 * user's Private Genre). The upsert never touches `isPrivate`, and Genres left
 * without books are kept, so a reader's Private Genre choice survives a book
 * moving between genres.
 *
 * The caller must pass the book's own `userId`. Safe to call with both
 * PrismaClient and TransactionClient.
 */
export async function syncBookGenres(
  db: TransactionClient,
  names: string[],
  bookId: number,
  userId: string,
): Promise<void> {
  const genreIds: string[] = [];
  for (const name of names) {
    const genre = await db.genre.upsert({
      where: { userId_name: { userId, name } },
      create: { name, userId },
      update: {},
      select: { id: true },
    });
    genreIds.push(genre.id);
  }

  await db.book.update({
    where: { id: bookId },
    data: { genres: { set: genreIds.map((id) => ({ id })) } },
  });
}
