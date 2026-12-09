import { TRPCError } from "@trpc/server";
import z from "zod";

import { performanceLogger } from "@/lib/common/logger";
import { getYearInTimezone } from "@/lib/reading";
import type { YearInReview, YearInReviewSettings } from "@/lib/year-in-review/year-in-review";
import { buildYearInReview, listEligibleYears } from "@/lib/year-in-review/year-in-review";

import { type AuthedContext, authedProcedure, createTRPCRouter } from "../init";

const getSettings = (ctx: AuthedContext): YearInReviewSettings => ({
  timezone: ctx.currentUser.timezone,
  readingThreshold: ctx.currentUser.defaultReadingThreshold,
});

/** The book fields the Year in Review builder reads. */
const reviewBookSelect = {
  id: true,
  status: true,
  pageCount: true,
  finishedAt: true,
  title: true,
  author: true,
  abandonedAt: true,
  coverUrl: true,
  rating: true,
} as const;

/** The book fields each progress entry carries for the Year in Review builder. */
const reviewProgressBookSelect = { id: true, pageCount: true, title: true } as const;

export const yearInReviewRouter = createTRPCRouter({
  getReview: authedProcedure
    .input(z.number().int().positive())
    .query(async ({ ctx, input: year }): Promise<YearInReview> => {
      ctx.logger.debug({ year }, "Getting Year in Review");

      const loadTimer = performanceLogger("DB: Load Year in Review data", 1000, ctx.logger);
      loadTimer.start();
      const [books, readingGoal, progress] = await Promise.all([
        ctx.db.book.findMany({ where: { userId: ctx.currentUser.id }, select: reviewBookSelect }),
        ctx.db.readingGoal.findUnique({ where: { userId_year: { userId: ctx.currentUser.id, year } } }),
        // All-time, not just the year's: earlier entries are the baseline for Pages Read and each day's streak pages
        ctx.db.readingProgress.findMany({
          where: { userId: ctx.currentUser.id },
          include: { book: { select: reviewProgressBookSelect } },
          orderBy: { createdAt: "asc" },
        }),
      ]);
      loadTimer.end({ year, bookCount: books.length, progressCount: progress.length });

      const result = buildYearInReview({
        year,
        now: new Date(),
        books,
        goal: readingGoal?.goal ?? null,
        progress,
        minimumPagesForStreak: ctx.currentUser.minimumPagesForStreak,
        settings: getSettings(ctx),
      });

      if (!result.eligible) {
        throw new TRPCError({ code: "NOT_FOUND", message: `No Year in Review for ${year}` });
      }

      return result.review;
    }),

  getEligibleYears: authedProcedure.query(async ({ ctx }): Promise<{ years: number[]; currentYear: number }> => {
    ctx.logger.debug("Getting Year in Review eligible years");

    const books = await ctx.db.book.findMany({
      where: { userId: ctx.currentUser.id, status: "READ", finishedAt: { not: null } },
      select: reviewBookSelect,
    });

    return {
      years: listEligibleYears(books, getSettings(ctx)),
      currentYear: getYearInTimezone(new Date(), ctx.currentUser.timezone),
    };
  }),
});
