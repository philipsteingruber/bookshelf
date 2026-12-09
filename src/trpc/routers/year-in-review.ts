import { TRPCError } from "@trpc/server";
import z from "zod";

import { performanceLogger } from "@/lib/common/logger";
import { getYearInTimezone } from "@/lib/reading";
import { loadEligibleYears, loadYearInReviewInput } from "@/lib/year-in-review/load";
import type { YearInReviewSettings } from "@/lib/year-in-review/stat-module";
import type { YearInReview } from "@/lib/year-in-review/year-in-review";
import { buildYearInReview } from "@/lib/year-in-review/year-in-review";

import { type AuthedContext, authedProcedure, createTRPCRouter } from "../init";

const getSettings = (ctx: AuthedContext): YearInReviewSettings => ({
  timezone: ctx.currentUser.timezone,
  readingThreshold: ctx.currentUser.defaultReadingThreshold,
});

export const yearInReviewRouter = createTRPCRouter({
  getReview: authedProcedure
    .input(z.number().int().positive())
    .query(async ({ ctx, input: year }): Promise<YearInReview> => {
      ctx.logger.debug({ year }, "Getting Year in Review");

      const loadTimer = performanceLogger("DB: Load Year in Review data", 1000, ctx.logger);
      loadTimer.start();
      const input = await loadYearInReviewInput(ctx.db, {
        userId: ctx.currentUser.id,
        year,
        settings: getSettings(ctx),
        minimumPagesForStreak: ctx.currentUser.minimumPagesForStreak,
      });
      loadTimer.end({ year, bookCount: input.books.length });

      const result = buildYearInReview(input);

      if (!result.eligible) {
        throw new TRPCError({ code: "NOT_FOUND", message: `No Year in Review for ${year}` });
      }

      return result.review;
    }),

  getEligibleYears: authedProcedure.query(async ({ ctx }): Promise<{ years: number[]; currentYear: number }> => {
    ctx.logger.debug("Getting Year in Review eligible years");

    return {
      years: await loadEligibleYears(ctx.db, ctx.currentUser.id, getSettings(ctx)),
      currentYear: getYearInTimezone(new Date(), ctx.currentUser.timezone),
    };
  }),
});
