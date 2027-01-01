import { TRPCError } from "@trpc/server";
import z from "zod";

import type { PrismaClient, ReadingGoal, ReadingProgress } from "@/generated/prisma/client";
import { isBookPrivate, notPrivateBookWhere, PRIVACY_SELECT } from "@/lib/book";
import { performanceLogger } from "@/lib/common/logger";
import { ImportRowError, importFromCSV, importFromJSON } from "@/lib/import";
import {
  buildCurrentYearReadingCalendar,
  buildBooksPerMonth,
  buildGoalPace,
  buildRecentPages,
  buildWeeklyPages,
  calculatePagesReadByYear,
  calculateYearlyStats,
  computeReadingStats,
  getYearInTimezone,
  getYearPositionInTimezone,
  READING_STATS_BOOK_SELECT,
} from "@/lib/reading";
import type { ReadingCalendarBook } from "@/lib/reading";
import { bookCSVSchema, goalCSVSchema, importJSONSchema, progressCSVSchema } from "@/lib/schemas";
import type { BookForExport, ExportData, ImportResults } from "@/lib/types";

import { authedProcedure, createTRPCRouter } from "../init";

/**
 * The reader's counted books with all of their progress, not only this year's: an earlier entry is the
 * baseline for a day's pages. Every Pages Read calculation loads its books here. Private Books count toward no
 * reading stat (ADR 0003) unless the dashboard's toggle asks for them (ADR 0007).
 */
const findCountedBooksWithProgress = async (
  db: PrismaClient,
  userId: string,
  includePrivate: boolean,
): Promise<{ books: CountedBook[]; progress: ReadingProgress[] }> => {
  const books = await db.book.findMany({
    // Only narrows the rows fetched: isBookPrivate below is the source of truth
    where: { userId, AND: includePrivate ? [] : [notPrivateBookWhere] },
    select: {
      ...READING_STATS_BOOK_SELECT,
      ...PRIVACY_SELECT,
      // Whole rows, oldest first: the dashboard stats read them as they are
      readingProgresses: { orderBy: { createdAt: "asc" } },
    },
  });
  const countedBooks = includePrivate ? books : books.filter((book) => !isBookPrivate(book));

  return { books: countedBooks, progress: countedBooks.flatMap((book) => book.readingProgresses) };
};

/** The dashboard passes its private-books toggle; every other caller omits the input and leaves Private Books out. */
const includePrivateInput = z.object({ includePrivate: z.boolean().default(false) }).default({ includePrivate: false });

/** The reader's goal for a year, created with the schema's default when the year has none. */
const findOrCreateReadingGoal = (db: PrismaClient, userId: string, year: number): Promise<ReadingGoal> =>
  db.readingGoal.upsert({
    where: { userId_year: { userId, year } },
    // goal defaults to 20 (specified in schema)
    create: { userId, year },
    update: {},
  });

type CountedBook = ReadingCalendarBook & { title: string; readingProgresses: ReadingProgress[] };

export const userRouter = createTRPCRouter({
  setReadingGoal: authedProcedure.input(z.number().int().positive()).mutation(async ({ ctx, input: newGoal }) => {
    ctx.logger.debug({ newGoal }, "Setting new yearly goal");

    const currentYear = getYearInTimezone(new Date(), ctx.currentUser.timezone);

    const upsertReadingGoalTimer = performanceLogger("DB: Upsert new Reading Goal");

    upsertReadingGoalTimer.start();
    const readingGoal = await ctx.db.readingGoal.upsert({
      where: {
        userId_year: { userId: ctx.currentUser.id, year: currentYear },
      },
      create: {
        userId: ctx.currentUser.id,
        year: currentYear,
        goal: newGoal,
      },
      update: { goal: newGoal },
    });

    ctx.logger.info({ newGoal, year: currentYear }, "Reading goal updated");
    return { readingGoal };
  }),

  getReadingGoal: authedProcedure.query(async ({ ctx }) => {
    ctx.logger.debug("Getting yearly goal");

    const currentYear = getYearInTimezone(new Date(), ctx.currentUser.timezone);

    const getReadingGoalTimer = performanceLogger(
      "DB: Get reading goal object (or create if it doesn't exist) for current year",
      1000,
      ctx.logger,
    );

    getReadingGoalTimer.start();
    const readingGoal = await findOrCreateReadingGoal(ctx.db, ctx.currentUser.id, currentYear);
    getReadingGoalTimer.end();

    return {
      readingGoal,
      defaultReadingThreshold: ctx.currentUser.defaultReadingThreshold,
    };
  }),

  getReadingGoalHistory: authedProcedure.query(async ({ ctx }) => {
    ctx.logger.debug("Getting reading goal history");

    const getReadingGoalHistoryTimer = performanceLogger("DB: Get reading goal history", 1000, ctx.logger);

    getReadingGoalHistoryTimer.start();
    const readingGoalHistory = await ctx.db.readingGoal.findMany({
      where: { userId: ctx.currentUser.id },
      orderBy: { year: "desc" },
    });
    getReadingGoalHistoryTimer.end();

    return { readingGoalHistory };
  }),

  setReadingGoalThreshold: authedProcedure
    .input(z.number().int().nonnegative())
    .mutation(async ({ ctx, input: newThreshold }) => {
      ctx.logger.debug({ newThreshold }, "Setting new default reading goal threshold");

      const setReadingGoalThresholdTimer = performanceLogger(
        "DB: Update default reading threshold on user",
        1000,
        ctx.logger,
      );

      setReadingGoalThresholdTimer.start();
      await ctx.db.user.update({
        where: { id: ctx.currentUser.id },
        data: { defaultReadingThreshold: newThreshold },
      });
      setReadingGoalThresholdTimer.end({ newThreshold });

      ctx.logger.info({ newThreshold }, "Reading goal threshold updated");
      return { newThreshold };
    }),

  getYearlyBookStats: authedProcedure.input(includePrivateInput).query(async ({ ctx, input }) => {
    ctx.logger.debug("Getting yearly book stats");

    const { defaultReadingThreshold: threshold, timezone } = ctx.currentUser;

    // Every book, not only finished ones: Pages Read counts books still being read and Abandoned Books
    const { books, progress } = await findCountedBooksWithProgress(ctx.db, ctx.currentUser.id, input.includePrivate);

    const now = new Date();
    const stats = calculateYearlyStats(books, threshold, timezone);
    const pagesReadByYear = calculatePagesReadByYear({ now, timezone, books, progress });

    return {
      booksFinishedByYear: stats.booksFinishedByYear,
      pagesReadByYear,
      // The reader's year, so goal stats never take "this year" from the browser clock
      yearPosition: getYearPositionInTimezone(now, timezone),
    };
  }),

  getUserStats: authedProcedure.input(includePrivateInput).query(async ({ ctx, input }) => {
    ctx.logger.debug("Getting user stats");

    const { minimumPagesForStreak, timezone } = ctx.currentUser;

    // Every counted book, with or without progress: a Read book with none still counts toward the total, as in the
    // Year in Review. Progress on Private Books counts toward none of the reading stats unless the dashboard's toggle asks for it (ADR 0003, ADR 0007).
    const { books: countedBooks, progress } = await findCountedBooksWithProgress(
      ctx.db,
      ctx.currentUser.id,
      input.includePrivate,
    );
    const countedProgress = countedBooks
      .flatMap(({ readingProgresses, ...book }) => readingProgresses.map((entry) => ({ ...entry, book })))
      .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

    const now = new Date();
    const stats = computeReadingStats(countedProgress, { minimumPagesForStreak, timezone }, now, countedBooks);
    const recentPages = buildRecentPages({ now, timezone, books: countedBooks, progress });

    return {
      ...recentPages,
      currentStreak: stats.currentStreak,
      longestStreak: stats.longestStreak,
      lastReadingDate: stats.lastReadingDate,
      isActiveToday: stats.isActiveToday,
      totalPagesRead: stats.totalPagesRead,
      totalActiveDays: stats.totalActiveDays,
      streakThreshold: minimumPagesForStreak,
      timezone,
    };
  }),

  getReadingCalendar: authedProcedure.query(async ({ ctx }) => {
    ctx.logger.debug("Getting the current year's Reading Calendar");

    const { books, progress } = await findCountedBooksWithProgress(ctx.db, ctx.currentUser.id, false);

    return buildCurrentYearReadingCalendar({
      now: new Date(),
      timezone: ctx.currentUser.timezone,
      books,
      progress,
    });
  }),

  /** The dashboard's trend charts: one series per chart, from the same counted books as the stats cards. */
  getDashboardCharts: authedProcedure.input(includePrivateInput).query(async ({ ctx, input }) => {
    ctx.logger.debug("Getting dashboard charts");

    const { books, progress } = await findCountedBooksWithProgress(ctx.db, ctx.currentUser.id, input.includePrivate);

    const { defaultReadingThreshold: threshold, timezone } = ctx.currentUser;
    const now = new Date();
    const readingGoal = await findOrCreateReadingGoal(ctx.db, ctx.currentUser.id, getYearInTimezone(now, timezone));

    return {
      weeklyPages: buildWeeklyPages({ now, timezone, books, progress }),
      goalPace: buildGoalPace({ now, timezone, threshold, goal: readingGoal.goal, books }),
      booksPerMonth: buildBooksPerMonth({ now, timezone, threshold, books }),
    };
  }),

  setStreakThreshold: authedProcedure
    .input(z.number().int().nonnegative().max(1000))
    .mutation(async ({ ctx, input: newThreshold }) => {
      ctx.logger.debug({ newThreshold }, "Setting new streak threshold");

      await ctx.db.user.update({
        where: { id: ctx.currentUser.id },
        data: { minimumPagesForStreak: newThreshold },
      });

      ctx.logger.info({ newThreshold }, "Streak threshold updated");
      return { success: true };
    }),

  setTimezone: authedProcedure.input(z.string().min(1).max(100)).mutation(async ({ ctx, input: timezone }) => {
    ctx.logger.debug({ timezone }, "Setting user timezone");

    // Only update if timezone has changed
    if (ctx.currentUser.timezone !== timezone) {
      await ctx.db.user.update({
        where: { id: ctx.currentUser.id },
        data: { timezone },
      });

      ctx.logger.info({ timezone }, "User timezone updated");
    }

    return { success: true };
  }),

  getTimezone: authedProcedure.query(({ ctx }) => {
    ctx.logger.debug("Getting user timezone");
    return { timezone: ctx.currentUser.timezone };
  }),

  getGenres: authedProcedure.query(async ({ ctx }) => {
    ctx.logger.debug("Getting genres");

    const genres = await ctx.db.genre.findMany({
      where: { userId: ctx.currentUser.id },
      select: { id: true, name: true, isPrivate: true },
      orderBy: { name: "asc" },
    });

    return { genres };
  }),

  setPrivateGenres: authedProcedure
    .input(z.object({ genreIds: z.array(z.string().min(1)) }))
    .mutation(async ({ ctx, input: { genreIds } }) => {
      ctx.logger.debug({ genreIds }, "Setting Private Genres");

      // Both writes share a transaction so a failure can't leave the Genres
      // half-updated.
      await ctx.db.$transaction(async (tx) => {
        await tx.genre.updateMany({
          where: { userId: ctx.currentUser.id, id: { in: genreIds } },
          data: { isPrivate: true },
        });
        await tx.genre.updateMany({
          where: { userId: ctx.currentUser.id, id: { notIn: genreIds } },
          data: { isPrivate: false },
        });
      });

      ctx.logger.info({ privateGenreCount: genreIds.length }, "Private Genres updated");
      return { success: true };
    }),

  getExportData: authedProcedure.mutation(async ({ ctx }) => {
    ctx.logger.debug("Getting export data");

    const exportDataTimer = performanceLogger("DB: Fetch all export data", 1000, ctx.logger);

    exportDataTimer.start();
    const [rawBooks, readingProgress, readingGoals, genres] = await Promise.all([
      ctx.db.book.findMany({
        where: { userId: ctx.currentUser.id },
        orderBy: { createdAt: "asc" },
        include: { series: true, genres: { select: { name: true }, orderBy: { name: "asc" } } },
      }),
      ctx.db.readingProgress.findMany({
        where: { userId: ctx.currentUser.id },
        include: {
          book: { select: { id: true, title: true, author: true } },
        },
        orderBy: { createdAt: "asc" },
      }),
      ctx.db.readingGoal.findMany({
        where: { userId: ctx.currentUser.id },
        orderBy: { year: "asc" },
      }),
      ctx.db.genre.findMany({
        where: { userId: ctx.currentUser.id },
        select: { name: true, isPrivate: true },
        orderBy: { name: "asc" },
      }),
    ]);

    // Flatten series relation to a plain name string to preserve export format,
    // and Genres to their names (their private flags are exported once, below).
    // absProgress is the ABS sync's own bookkeeping, not the reader's data.
    const books: BookForExport[] = rawBooks.map(
      ({ series, seriesId: _seriesId, absProgress: _absProgress, genres, ...book }) => ({
        ...book,
        series: series?.name ?? null,
        genres: genres.map((genre) => genre.name),
      }),
    );

    const user = await ctx.db.user.findUnique({
      where: { id: ctx.currentUser.id },
      select: {
        id: true,
        name: true,
        email: true,
        defaultReadingThreshold: true,
        minimumPagesForStreak: true,
        timezone: true,
        createdAt: true,
      },
    });
    exportDataTimer.end();

    ctx.logger.info(
      {
        bookCount: books.length,
        progressCount: readingProgress.length,
        goalCount: readingGoals.length,
      },
      "Export data retrieved",
    );

    return {
      user,
      books,
      readingProgress,
      readingGoals,
      genres,
      exportDate: new Date().toISOString(),
    };
  }),
  importData: authedProcedure
    .input(
      z.discriminatedUnion("format", [
        z.object({
          format: z.literal("json"),
          data: z.object({ json: importJSONSchema }),
        }),
        z.object({
          format: z.literal("csv"),
          data: z.object({
            books: z.array(bookCSVSchema).optional(),
            progress: z.array(progressCSVSchema).optional(),
            goals: z.array(goalCSVSchema).optional(),
          }),
        }),
      ]),
    )
    .mutation(async ({ input, ctx }) => {
      ctx.logger.info("Starting data import");

      const results: ImportResults = {
        created: { books: 0, progress: 0, goals: 0 },
        skipped: { books: 0, progress: 0, goals: 0 },
      };

      try {
        await ctx.db.$transaction(async (tx) => {
          if (input.format === "json") {
            await importFromJSON(tx, ctx, input.data.json as unknown as ExportData, results);
          } else {
            await importFromCSV(tx, ctx, input.data, results);
          }
        });
      } catch (error) {
        if (!(error instanceof ImportRowError)) {
          ctx.logger.error({ err: error }, "Data import failed; nothing was saved");
          // The import dialog shows the server's message, so raw error text stays in the log and `cause`.
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Import failed. Nothing was imported.",
            cause: error,
          });
        }

        ctx.logger.error({ err: error, row: error.row, cause: error.cause }, "Data import failed; nothing was saved");
        // P2002 is Prisma's unique constraint violation: the data conflicts, so it is the caller's to fix.
        const isConflict = (error.cause as { code?: string } | undefined)?.code === "P2002";
        // The reader sees only the row and the outcome; the database's own text stays in the log and `cause`.
        throw new TRPCError({
          code: isConflict ? "BAD_REQUEST" : "INTERNAL_SERVER_ERROR",
          message: isConflict
            ? `Couldn't import ${error.row}: it conflicts with something already in your library. Nothing was imported.`
            : `Couldn't import ${error.row}. Nothing was imported.`,
          cause: error,
        });
      }

      return results;
    }),
});
