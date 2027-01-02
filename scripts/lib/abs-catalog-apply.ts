import type { PrismaClient } from "@/generated/prisma/client";

import type { CatalogCreate, CatalogLink } from "./abs-catalog-results";
import { extractErrorMessage } from "./calibre-constants";
import { createBook } from "./calibre-sync-apply";

// Creates the books Audiobookshelf has and Bookshelf doesn't, all as To Read: the
// progress sync that follows moves the started ones on. Loading the cover and page
// count is injected, since it reads from Audiobookshelf and uploads to Vercel Blob.
// Returns one error string per failed book; the rest still apply.
export async function applyCatalogCreates(
  db: PrismaClient,
  toCreate: CatalogCreate[],
  userId: string,
  loadFiles: (book: CatalogCreate) => Promise<{ coverUrl: string | null; pageCount: number | null }>,
): Promise<string[]> {
  const errors: string[] = [];
  for (const book of toCreate) {
    const newBook = {
      ...(await loadFiles(book)),
      details: book.item,
      link: { absItemId: book.item.absItemId },
      status: "TO_READ" as const,
      progress: 0,
      startedAt: null,
      rating: null,
      steamLevel: null,
    };
    const error = await createBook(db, newBook, userId, new Date(), "Audiobookshelf");
    if (error !== null) errors.push(error);
  }
  return errors;
}

// Raw SQL because a Prisma update would also bump updatedAt, which orders the
// "Recently updated" list, and a link is no update to the reader.
export async function applyLinks(db: PrismaClient, links: CatalogLink[]): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newAbsItemId } of links) {
    try {
      await db.$executeRaw`UPDATE "Book" SET "absItemId" = ${newAbsItemId} WHERE "id" = ${bookshelfBook.id}`;
    } catch (err) {
      errors.push(`Failed to link "${bookshelfBook.title}" to Audiobookshelf: ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}
