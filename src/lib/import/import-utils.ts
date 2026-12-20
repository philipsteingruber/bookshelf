import type { Book } from "@/generated/prisma/client";
import type { ReadingProgressKind, ReadStatus } from "@/generated/prisma/enums";
import type { TransactionClient } from "@/generated/prisma/internal/prismaNamespace";
import { isAbandonmentEntry } from "@/lib/reading/progress-kind";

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

  // upsertSeries saves the trimmed name, so look it up the same way.
  const seriesName = book.series?.trim();
  if (seriesName && book.seriesIndex) {
    const seriesRecord = await tx.series.findUnique({
      where: { name_userId: { name: seriesName, userId } },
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

/**
 * Exports from before entry kinds (ADR 0006) date a DNF book's abandonment only by its `dnfAt`. The imported book
 * gets one Abandonment entry at that date, carrying its progress so it credits no pages, unless the export's entries
 * for the book already hold one there.
 */
export const missingAbandonment = (
  book: { status: ReadStatus; progress: number; dnfAt?: Date | null },
  entries: { kind: ReadingProgressKind; createdAt: Date }[],
): { progress: number; kind: "ABANDONMENT"; createdAt: Date } | null => {
  const { dnfAt } = book;
  if (book.status !== "DNF" || !dnfAt) return null;

  const alreadyRecorded = entries.some(
    (entry) => isAbandonmentEntry(entry) && entry.createdAt.getTime() === dnfAt.getTime(),
  );
  return alreadyRecorded ? null : { progress: book.progress, kind: "ABANDONMENT", createdAt: dnfAt };
};

/** A failure while saving one imported row; `row` names it for the reader (e.g. `book "Title"`). */
export class ImportRowError extends Error {
  constructor(
    readonly row: string,
    cause: unknown,
  ) {
    super(`Failed to import ${row}`, { cause });
    this.name = "ImportRowError";
  }
}

/** Runs one row's work and, if it throws, rethrows it as an `ImportRowError` naming the row. */
export const atRow = async <T>(row: string, work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    throw new ImportRowError(row, error);
  }
};
