import type { Book } from "@/generated/prisma/client";
import type { ReadStatus } from "@/generated/prisma/enums";
import type { TransactionClient } from "@/generated/prisma/internal/prismaNamespace";

export const findConflictingBook = async (
  tx: TransactionClient,
  userId: string,
  book: {
    calibreId?: number | null;
    isbn?: string | null;
    series?: string | null;
    seriesIndex?: number | null;
  },
): Promise<Book | null> => {
  // calibreId is unique per user, so a clash would abort the whole import transaction.
  if (book.calibreId) {
    const byCalibreId = await tx.book.findUnique({
      where: { calibreId_userId: { calibreId: book.calibreId, userId } },
    });
    if (byCalibreId) return byCalibreId;
  }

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

/** finishedAt only exists while a book is READ (#26); any other imported date is dropped. */
export const importedFinishedAt = (status: ReadStatus, finishedAt: Date | null): Date | null =>
  status === "READ" ? finishedAt : null;

/** dnfAt only exists while a book is DNF (ADR 0001); any other imported date is dropped. */
export const importedDnfAt = (status: ReadStatus, dnfAt: Date | null | undefined): Date | null =>
  status === "DNF" ? (dnfAt ?? null) : null;
