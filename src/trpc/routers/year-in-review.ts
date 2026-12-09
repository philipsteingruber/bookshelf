import { TRPCError } from "@trpc/server";
import z from "zod";

import { performanceLogger } from "@/lib/common/logger";
import { getYearInTimezone } from "@/lib/reading/reading-stats-utils";
import type { YearInReview, YearInReviewInput, YearInReviewSettings } from "@/lib/year-in-review/year-in-review";
import { buildYearInReview, listEligibleYears } from "@/lib/year-in-review/year-in-review";

import { type AuthedContext, authedProcedure, createTRPCRouter } from "../init";

const getSettings = (ctx: AuthedContext): YearInReviewSettings => ({
  timezone: ctx.currentUser.timezone,
  readingThreshold: ctx.currentUser.defaultReadingThreshold,
});

/** The book fields the Year in Review builder reads. Extend it when a new stat needs more. */
const reviewBookSelect = { id: true, status: true, pageCount: true, finishedAt: true } as const;

/**
 * Loads everything `buildYearInReview` needs for one year. New stats that need more data
 * (reading progress, authors, ...) load it here so the builder stays free of I/O.
 */
const loadYearInReviewInput = async (ctx: AuthedContext, year: number): Promise<YearInReviewInput> => {
  const userId = ctx.currentUser.id;
  const loadTimer = performanceLogger("DB: Load Year in Review data", 1000, ctx.logger);
  loadTimer.start();

  const [books, readingGoal] = await Promise.all([
    ctx.db.book.findMany({ where: { userId }, select: reviewBookSelect }),
    ctx.db.readingGoal.findUnique({ where: { userId_year: { userId, year } } }),
  ]);
  loadTimer.end({ year, bookCount: books.length });

  return { year, now: new Date(), books, goal: readingGoal?.goal ?? null, settings: getSettings(ctx) };
};

export const yearInReviewRouter = createTRPCRouter({
  getReview: authedProcedure
    .input(z.number().int().positive())
    .query(async ({ ctx, input: year }): Promise<YearInReview> => {
      ctx.logger.debug({ year }, "Getting Year in Review");

      const result = buildYearInReview(await loadYearInReviewInput(ctx, year));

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
