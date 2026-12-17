import type { Book, ReadingProgress } from "@/generated/prisma/client";
import { calculatePagesFromProgress } from "@/lib/book";

import { creditBaselineRows } from "./progress-kind";

export type PageCreditBook = Pick<Book, "id" | "status" | "pageCount" | "finishedAt">;
export type PageCreditProgress = Pick<ReadingProgress, "bookId" | "progress" | "kind" | "createdAt">;

export interface PageCreditInput {
  books: PageCreditBook[];
  /** All of the reader's progress on those books. */
  progress: PageCreditProgress[];
}

/** Pages Read credited to one book at one moment. */
export interface PageCredit {
  bookId: number;
  createdAt: Date;
  pages: number;
}

/**
 * Every moment that credits Pages Read, in date order. Each progress entry credits the pages since the same
 * book's previous entry; a drop (a correction or a Restart) credits nothing, and reading on from the lower point
 * credits again. A READ book's unlogged pages count on its finish date. This is the one place the rule lives:
 * the Reading Calendar, the Year in Review and the dashboard's lifetime total all go through it, so they can
 * never disagree. A Restart entry carries 0: it credits nothing and is the baseline the reading after it is
 * credited from. An Abandonment is skipped: it credits nothing and isn't a baseline, so a stale one can't hide or
 * invent pages. Callers filter out Private Books before calling.
 */
export const creditPagesRead = ({ books, progress }: PageCreditInput): PageCredit[] => {
  // Finishing a book reads it to 100%: pages left after its last logged progress count on the finish date
  const finishEntries: PageCreditProgress[] = books.flatMap((book) =>
    book.status === "READ" && book.finishedAt != null
      ? [{ bookId: book.id, progress: 100, kind: "PROGRESS" as const, createdAt: book.finishedAt }]
      : [],
  );

  return creditEntries(books, [...progress, ...finishEntries]);
};

/**
 * Every moment logged progress credits Pages Read, by the same per-entry rule as `creditPagesRead` but without a
 * READ book's unlogged pages: the dashboard's daily and weekly page stats, which count logged reading only.
 */
export const creditLoggedPages = ({ books, progress }: PageCreditInput): PageCredit[] => creditEntries(books, progress);

const creditEntries = (
  books: Pick<PageCreditBook, "id" | "pageCount">[],
  entries: PageCreditProgress[],
): PageCredit[] => {
  const pageCounts = new Map(books.map((book) => [book.id, book.pageCount]));
  const previousProgressByBook = new Map<number, number>();

  return creditBaselineRows(entries)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .flatMap((entry) => {
      const previous = previousProgressByBook.get(entry.bookId) ?? 0;
      previousProgressByBook.set(entry.bookId, entry.progress);

      const pageCount = pageCounts.get(entry.bookId) ?? null;
      const pages = Math.max(
        0,
        calculatePagesFromProgress(entry.progress, pageCount) - calculatePagesFromProgress(previous, pageCount),
      );
      return pages === 0 ? [] : [{ bookId: entry.bookId, createdAt: entry.createdAt, pages }];
    });
};

/** The reader's lifetime Pages Read: every credit from `creditPagesRead`, whatever year it falls in. */
export const calculateTotalPagesRead = (input: PageCreditInput): number =>
  creditPagesRead(input).reduce((sum, credit) => sum + credit.pages, 0);
