import type { Book } from "@/generated/prisma/client";
import type { ReadStatus } from "@/generated/prisma/enums";
import type { TransactionClient } from "@/generated/prisma/internal/prismaNamespace";
import { statusHasAbandonedAt, statusHasFinishedAt } from "@/lib/book/status-transition";

export const findConflictingBook = async (
  tx: TransactionClient,
  userId: string,
  book: {
    isbn?: string | null;
    series?: string | null;
    seriesIndex?: number | null;
  },
): Promise<Book | null> => {
  if (book.isbn) {
    const byISBN = await tx.book.findUnique({
      where: { isbn_userId: { isbn: book.isbn, userId } },
    });
    if (byISBN) return byISBN;
  }

  if (book.series && book.seriesIndex) {
    const seriesRecord = await tx.series.findUnique({
      where: { name_userId: { name: book.series, userId } },
    });
    if (seriesRecord) {
      const bySeries = await tx.book.findFirst({
        where: { seriesId: seriesRecord.id, seriesIndex: book.seriesIndex },
      });
      if (bySeries) return bySeries;
    }
  }

  return null;
};

/** finishedAt only exists while a book is READ; any other imported date is dropped. */
export const importedFinishedAt = (
  status: ReadStatus,
  finishedAt: Date | null,
): Date | null => (statusHasFinishedAt(status) ? finishedAt : null);

/** abandonedAt only exists while a book is DNF (ADR 0001); any other imported date is dropped. */
export const importedAbandonedAt = (
  status: ReadStatus,
  abandonedAt: Date | null | undefined,
): Date | null => (statusHasAbandonedAt(status) ? (abandonedAt ?? null) : null);
