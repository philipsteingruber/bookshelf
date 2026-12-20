import z from "zod";

import { PRIVACY_SELECT } from "@/lib/book/privacy";
import { performanceLogger } from "@/lib/common/logger";
import { periodSelectionSchema } from "@/lib/period-stats/period";
import {
  buildPeriodStats,
  listPastReadingYears,
  type PeriodStats,
  type PeriodStatsBook,
  type PeriodStatsProgress,
} from "@/lib/period-stats/period-stats";
import { creditedAuthorsSelect, toReviewAuthors } from "@/lib/year-in-review/credited-authors";

import { type AuthedContext, authedProcedure, createTRPCRouter } from "../init";

const statsBookSelect = {
  id: true,
  status: true,
  pageCount: true,
  finishedAt: true,
  rating: true,
  ...creditedAuthorsSelect,
  ...PRIVACY_SELECT,
} as const;

/**
 * All of the reader's books and progress, Private Books included: the builder drops them, so it owns the rule.
 * Computed on read (ADR 0004), not cached.
 */
const loadStatsData = async (
  ctx: AuthedContext,
): Promise<{ books: PeriodStatsBook[]; progress: PeriodStatsProgress[] }> => {
  const userId = ctx.currentUser.id;
  const timer = performanceLogger("DB: Load Stats data", 1000, ctx.logger);
  timer.start();
  const [books, progress] = await Promise.all([
    ctx.db.book.findMany({ where: { userId }, select: statsBookSelect }),
    ctx.db.readingProgress.findMany({
      where: { userId },
      select: { bookId: true, progress: true, kind: true, createdAt: true },
    }),
  ]);
  timer.end({ bookCount: books.length });

  return { books: books.map(({ authors, ...book }) => ({ ...book, authors: toReviewAuthors(authors) })), progress };
};

export const statsRouter = createTRPCRouter({
  getPeriodStats: authedProcedure
    .input(z.object({ period: periodSelectionSchema, genres: z.array(z.string()).default([]) }))
    .query(async ({ ctx, input }): Promise<PeriodStats> => {
      ctx.logger.debug(input, "Getting Stats for a Period");

      return buildPeriodStats({
        ...(await loadStatsData(ctx)),
        selection: input.period,
        genres: input.genres,
        now: new Date(),
        settings: { timezone: ctx.currentUser.timezone, readingThreshold: ctx.currentUser.defaultReadingThreshold },
      });
    }),

  /** What the Stats page's pickers offer: past years with reading, and the Genres that aren't private. */
  getOptions: authedProcedure.query(async ({ ctx }): Promise<{ years: number[]; genres: string[] }> => {
    ctx.logger.debug("Getting Stats options");

    const [data, genres] = await Promise.all([
      loadStatsData(ctx),
      ctx.db.genre.findMany({
        where: { userId: ctx.currentUser.id, isPrivate: false },
        select: { name: true },
        orderBy: { name: "asc" },
      }),
    ]);
    return {
      years: listPastReadingYears({ ...data, now: new Date(), timezone: ctx.currentUser.timezone }),
      genres: genres.map(({ name }) => name),
    };
  }),
});
