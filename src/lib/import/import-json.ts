import type { TransactionClient } from "@/generated/prisma/internal/prismaNamespace";
import {
  computeAuthorFields,
  createTitleSort,
  parseAuthorString,
  syncBookAuthors,
  syncBookGenres,
  upsertSeries,
} from "@/lib/book";
import { atRow, findConflictingBook, importedFinishedAt, missingAbandonment } from "@/lib/import/import-utils";
import type { ExportData, ImportResults } from "@/lib/types";
import type { AuthedContext } from "@/trpc/init";

export const importFromJSON = async (
  tx: TransactionClient,
  ctx: AuthedContext,
  data: ExportData,
  results: ImportResults,
): Promise<void> => {
  const bookIdMap = new Map<number, number>();
  const createdBooks: { exportedBook: ExportData["books"][number]; newBookId: number }[] = [];

  // Genres go first so the books below link to them with their private flags already restored.
  for (const genre of data.genres) {
    await atRow(`genre "${genre.name}"`, () =>
      tx.genre.upsert({
        where: { userId_name: { userId: ctx.currentUser.id, name: genre.name } },
        create: { userId: ctx.currentUser.id, name: genre.name, isPrivate: genre.isPrivate },
        update: { isPrivate: genre.isPrivate },
      }),
    );
  }

  for (const book of data.books) {
    await atRow(`book "${book.title}"`, async () => {
      const existing = await findConflictingBook(tx, ctx.currentUser.id, book);

      if (existing) {
        results.skipped.books++;
        bookIdMap.set(book.id, existing.id);
        return;
      }

      const authorNames = parseAuthorString(book.author);
      const { author, authorSort } = computeAuthorFields(authorNames);

      const newBook = await tx.book.create({
        data: {
          userId: ctx.currentUser.id,
          title: book.title,
          titleSort: createTitleSort(book.title), // from @/lib/book/book-utils
          author,
          authorSort,
          pageCount: book.pageCount,
          progress: book.progress,
          status: book.status,
          privacyMode: book.privacyMode,
          rating: book.rating,
          goodreadsRating: book.goodreadsRating,
          goodreadsUrl: book.goodreadsUrl,
          googleBooksUrl: book.googleBooksUrl,
          review: book.review,
          coverUrl: book.coverUrl,
          isbn: book.isbn,
          calibreId: book.calibreId ?? null,
          seriesId: book.series ? await upsertSeries(tx, book.series, ctx.currentUser.id) : null,
          seriesIndex: book.seriesIndex,
          publishedYear: book.publishedYear,
          summary: book.summary,
          startedAt: book.startedAt,
          finishedAt: importedFinishedAt(book.status, book.finishedAt),
          resetAt: book.resetAt ?? null,
          createdAt: book.createdAt,
          updatedAt: book.updatedAt,
        },
      });

      await syncBookAuthors(tx, authorNames, newBook.id, ctx.currentUser.id);
      if (book.genres.length > 0) {
        await syncBookGenres(tx, book.genres, newBook.id, ctx.currentUser.id);
      }

      bookIdMap.set(book.id, newBook.id);
      createdBooks.push({ exportedBook: book, newBookId: newBook.id });
      results.created.books++;
    });
  }

  for (const progress of data.readingProgress) {
    const newBookId = bookIdMap.get(progress.bookId);

    if (!newBookId) {
      results.skipped.progress++;
      continue;
    }

    await atRow("progress entry", () =>
      tx.readingProgress.create({
        data: {
          userId: ctx.currentUser.id,
          bookId: newBookId,
          progress: progress.progress,
          kind: progress.kind,
          comments: progress.comments,
          createdAt: progress.createdAt,
        },
      }),
    );

    results.created.progress++;
  }

  for (const { exportedBook, newBookId } of createdBooks) {
    const abandonment = missingAbandonment(
      exportedBook,
      data.readingProgress.filter((entry) => entry.bookId === exportedBook.id),
    );
    if (!abandonment) continue;

    await atRow(`abandonment of "${exportedBook.title}"`, () =>
      tx.readingProgress.create({
        data: { userId: ctx.currentUser.id, bookId: newBookId, ...abandonment },
      }),
    );
    results.created.progress++;
  }

  for (const goal of data.readingGoals) {
    await atRow(`goal for ${goal.year}`, () =>
      tx.readingGoal.upsert({
        where: {
          userId_year: {
            userId: ctx.currentUser.id,
            year: goal.year,
          },
        },
        create: {
          userId: ctx.currentUser.id,
          year: goal.year,
          goal: goal.goal,
        },
        update: { goal: goal.goal },
      }),
    );

    results.created.goals++;
  }
};
