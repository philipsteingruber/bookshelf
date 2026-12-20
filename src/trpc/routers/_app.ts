import { createTRPCRouter } from "../init";

import { bookRouter } from "./book";
import { goodReadsRouter } from "./goodreads";
import { readingProgressRouter } from "./reading-progress";
import { recommendationsRouter } from "./recommendations";
import { statsRouter } from "./stats";
import { userRouter } from "./user";
import { yearInReviewRouter } from "./year-in-review";

export const appRouter = createTRPCRouter({
  user: userRouter,
  book: bookRouter,
  readingProgress: readingProgressRouter,
  goodReads: goodReadsRouter,
  recommendations: recommendationsRouter,
  yearInReview: yearInReviewRouter,
  stats: statsRouter,
});

export type AppRouter = typeof appRouter;
