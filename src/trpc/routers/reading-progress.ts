import { TRPCError } from "@trpc/server";
import { subDays } from "date-fns";
import z from "zod";

import type { Book, ReadingProgress } from "@/generated/prisma/client";
import { isBookPrivate, PRIVACY_SELECT } from "@/lib/book";
import { performanceLogger } from "@/lib/common/logger";
import { bookUpdateForDeletion, type HistoryDeletionPlan, planHistoryDeletion } from "@/lib/reading/history-deletion";
import { CREDIT_BASELINE_WHERE, isReadingRow, isRestartEntry } from "@/lib/reading/progress-kind";

import { requireOwnedBook, requireOwnedReadingProgress } from "../helpers";
import { authedProcedure, createTRPCRouter } from "../init";

export const readingProgressRouter = createTRPCRouter({
  createReadingProgressInstance: authedProcedure
    .input(
      z.object({
        bookId: z.int().min(1),
        newProgress: z.int().min(0).max(100).optional(),
        newPagesRead: z.int().min(0).optional(),
        comments: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      ctx.logger.debug("Creating new ReadingProgress instance");

      if (!input.newPagesRead && !input.newProgress) {
        ctx.logger.error(
          {
            bookId: input.bookId,
            newProgress: input.newProgress,
            newPagesRead: input.newPagesRead,
          },
          "Tried to create reading progress without supplying progress data",
        );
        throw new TRPCError({ code: "BAD_REQUEST" });
      }

      const book = await requireOwnedBook(ctx, input.bookId);

      if (input.newPagesRead !== undefined && !book.pageCount) {
        ctx.logger.warn({ bookId: input.bookId }, "Tried to log pages-read progress on a book without pageCount");
        throw new TRPCError({ code: "BAD_REQUEST" });
      }

      const progress = input.newProgress ?? Math.floor(((input.newPagesRead ?? 0) / (book.pageCount ?? 1)) * 100);

      if (progress < 0 || progress > 100) {
        ctx.logger.warn(
          {
            calculatedProgress: progress,
            newPagesRead: input.newPagesRead,
            newProgress: input.newProgress,
            pageCount: book.pageCount,
            bookId: input.bookId,
          },
          "Calculated progress not in valid range (0-100)",
        );
        throw new TRPCError({ code: "BAD_REQUEST" });
      }

      if (progress <= book.progress) {
        ctx.logger.warn(
          {
            newProgress: progress,
            oldProgress: book.progress,
            bookId: book.id,
          },
          "Tried to create a reading progress instance with less progress than book's progress",
        );
        throw new TRPCError({ code: "BAD_REQUEST" });
      }

      const readingProgressTimer = performanceLogger(
        "DB: Starting transaction - Create ReadingProgress, Update book progress/status",
        1000,
        ctx.logger,
      );

      let result: { readingProgress: ReadingProgress; updatedBook: Book };
      readingProgressTimer.start();

      try {
        result = await ctx.db.$transaction(async (tx) => {
          const readingProgress = await tx.readingProgress.create({
            data: {
              userId: ctx.currentUser.id,
              bookId: book.id,
              progress,
              comments: input.comments,
            },
          });

          const updateData: {
            progress: number;
            status?: "READ";
            finishedAt?: Date;
          } = {
            progress,
          };

          if (progress === 100) {
            updateData.status = "READ";
            // Re-finishing a READ book keeps its original finish date (#26).
            if (!(book.status === "READ" && book.finishedAt)) {
              updateData.finishedAt = new Date();
            }
          }

          const updatedBook = await tx.book.update({
            data: updateData,
            where: { id: input.bookId },
          });

          return { readingProgress, updatedBook };
        });

        readingProgressTimer.end({ success: true });
      } catch (error) {
        readingProgressTimer.end({ success: false });
        ctx.logger.error({ bookId: input.bookId, progress, error }, "Failed to create reading progress/update book");
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to update reading progress",
          cause: error,
        });
      }

      ctx.logger.info(
        {
          bookId: input.bookId,
          readingProgressId: result.readingProgress.id,
          oldProgress: book.progress,
          newProgress: result.updatedBook.progress,
          oldStatus: book.status,
          newStatus: result.updatedBook.status,
        },
        "ReadingProcess created, Book progress updated",
      );
      return {
        readingProgress: result.readingProgress,
        updatedBook: result.updatedBook,
      };
    }),
  getProgressHistory: authedProcedure.input(z.int().min(1)).query(async ({ ctx, input: bookId }) => {
    ctx.logger.debug({ bookId }, "Getting reading progress history");
    await requireOwnedBook(ctx, bookId);

    const fetchReadingProgressHistoryTimer = performanceLogger("DB: Fetch reading progress history", 1000, ctx.logger);

    fetchReadingProgressHistoryTimer.start();
    const readingProgressHistory = await ctx.db.readingProgress.findMany({
      where: { bookId, userId: ctx.currentUser.id },
      orderBy: { createdAt: "asc" },
    });
    fetchReadingProgressHistoryTimer.end({ bookId });

    return { readingProgressHistory };
  }),
  getAllReadingProgress: authedProcedure.query(async ({ ctx }) => {
    ctx.logger.debug("Fetching all reading progress for stats calculation");

    const fetchAllProgressTimer = performanceLogger("DB: Fetch all reading progress", 1000, ctx.logger);

    fetchAllProgressTimer.start();
    const allProgress = await ctx.db.readingProgress.findMany({
      where: { userId: ctx.currentUser.id },
      include: {
        book: {
          select: {
            pageCount: true,
            id: true,
            title: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
    fetchAllProgressTimer.end({ count: allProgress.length });

    return { allProgress };
  }),
  deleteReadingProgressInstance: authedProcedure
    .input(z.string().min(1))
    .mutation(async ({ input: readingProgressId, ctx }) => {
      ctx.logger.debug({ readingProgressId }, "Deleting reading progress instance");

      const readingProgressToDelete = await requireOwnedReadingProgress(ctx, readingProgressId);

      const deleteReadingProgressTransactionTimer = performanceLogger(
        "DB: Transaction - Delete ReadingProgress / Update Book Progress",
        1000,
        ctx.logger,
      );

      deleteReadingProgressTransactionTimer.start();
      let plan: HistoryDeletionPlan;
      try {
        plan = await ctx.db.$transaction(async (tx) => {
          // The entry, the book's status and its history are all read here, so the plan sees one consistent state
          const [bookHistory, book] = await Promise.all([
            tx.readingProgress.findMany({
              where: { bookId: readingProgressToDelete.bookId, userId: ctx.currentUser.id },
              select: { id: true, kind: true, progress: true, createdAt: true },
            }),
            tx.book.findUnique({ where: { id: readingProgressToDelete.bookId }, select: { status: true } }),
          ]);
          const entry = bookHistory.find((other) => other.id === readingProgressId);
          if (!entry || !book) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Reading progress not found" });
          }
          // Whether the entry may go and what that does to the book are decided in one place, shared with the
          // history table (ADR 0006)
          const deletionPlan = planHistoryDeletion(entry, { bookStatus: book.status, history: bookHistory });
          if ("refused" in deletionPlan) {
            return deletionPlan;
          }

          await tx.readingProgress.delete({
            where: { id: readingProgressId },
          });

          const bookUpdate = bookUpdateForDeletion(deletionPlan.effect);
          if (bookUpdate) {
            await tx.book.update({
              where: { id: readingProgressToDelete.bookId },
              data: bookUpdate,
            });
          }
          return deletionPlan;
        });
        deleteReadingProgressTransactionTimer.end({ success: true });
      } catch (error) {
        deleteReadingProgressTransactionTimer.end({ success: false });
        if (error instanceof TRPCError) {
          ctx.logger.warn({ readingProgressId }, "Reading progress was gone by the time it was deleted");
          throw error;
        }
        ctx.logger.error({ error, readingProgressId: readingProgressToDelete.id }, "Failed to delete reading progress");
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to delete reading progress",
          cause: error,
        });
      }

      if ("refused" in plan) {
        ctx.logger.warn(
          { readingProgressId, kind: readingProgressToDelete.kind, bookStatus: readingProgressToDelete.book.status },
          "Refused to delete reading history entry",
        );
        throw new TRPCError({ code: "CONFLICT", message: plan.refused });
      }

      ctx.logger.info(
        {
          readingProgressId,
          bookId: readingProgressToDelete.bookId,
          progress: readingProgressToDelete.progress,
        },
        "Reading progress instance deleted",
      );

      return;
    }),

  updateReadingProgressInstance: authedProcedure
    .input(
      z.object({
        progressId: z.string().min(1),
        newProgress: z.number().int().nonnegative().max(100),
        comments: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      ctx.logger.debug(
        { progressId: input.progressId, newProgress: input.newProgress },
        "Updating reading progress instance",
      );

      const readingProgress = await requireOwnedReadingProgress(ctx, input.progressId);

      // A marker (an Abandonment or a Restart) records an event, not reading: its progress isn't the reader's to
      // edit (ADR 0006). Delete it instead, where its own rules allow.
      if (!isReadingRow(readingProgress)) {
        ctx.logger.warn(
          { progressId: input.progressId, kind: readingProgress.kind },
          "Refused to edit a reading history marker",
        );
        throw new TRPCError({ code: "BAD_REQUEST", message: "Only logged progress can be edited." });
      }

      ctx.logger.debug(
        {
          progressId: input.progressId,
          bookId: readingProgress.bookId,
          currentProgress: readingProgress.progress,
          requestedProgress: input.newProgress,
        },
        "Fetched progress entry, validating constraints",
      );

      const fetchConstraintsTimer = performanceLogger(
        "DB: Fetch previous/next reading progress for chronological validation",
        1000,
        ctx.logger,
      );

      fetchConstraintsTimer.start();
      // A Restart is a neighbour too: progress after it is measured from its 0, and an entry before it isn't the
      // book's current progress. An Abandonment is neither.
      const previousReadingProgressInstance = await ctx.db.readingProgress.findFirst({
        where: {
          bookId: readingProgress.bookId,
          createdAt: { lt: readingProgress.createdAt },
          ...CREDIT_BASELINE_WHERE,
        },
        orderBy: { createdAt: "desc" },
      });
      const nextReadingProgressInstance = await ctx.db.readingProgress.findFirst({
        where: {
          bookId: readingProgress.bookId,
          createdAt: { gt: readingProgress.createdAt },
          ...CREDIT_BASELINE_WHERE,
        },
        orderBy: { createdAt: "asc" },
      });
      fetchConstraintsTimer.end({
        hasPreviousEntry: !!previousReadingProgressInstance,
        hasNextEntry: !!nextReadingProgressInstance,
      });

      if (previousReadingProgressInstance && input.newProgress <= previousReadingProgressInstance.progress) {
        ctx.logger.warn(
          {
            progressId: input.progressId,
            requestedProgress: input.newProgress,
            previousProgress: previousReadingProgressInstance.progress,
            previousProgressId: previousReadingProgressInstance.id,
          },
          "Validation failed: new progress not greater than previous entry",
        );
        throw new TRPCError({ code: "BAD_REQUEST" });
      }
      // A Restart after the entry drops to 0 whatever the entry says, so it sets no upper bound
      if (
        nextReadingProgressInstance &&
        !isRestartEntry(nextReadingProgressInstance) &&
        input.newProgress >= nextReadingProgressInstance.progress
      ) {
        ctx.logger.warn(
          {
            progressId: input.progressId,
            requestedProgress: input.newProgress,
            nextProgress: nextReadingProgressInstance.progress,
            nextProgressId: nextReadingProgressInstance.id,
          },
          "Validation failed: new progress not less than next entry",
        );
        throw new TRPCError({ code: "BAD_REQUEST" });
      }

      ctx.logger.debug(
        {
          progressId: input.progressId,
          bookId: readingProgress.bookId,
          willUpdateBookProgress: !nextReadingProgressInstance,
        },
        "Chronological validation passed, starting transaction",
      );

      const updateProgressTimer = performanceLogger(
        "DB: Transaction - Update ReadingProgress and optionally Book Progress",
        1000,
        ctx.logger,
      );

      updateProgressTimer.start();
      const updatedProgress = await ctx.db.$transaction(async (tx) => {
        try {
          ctx.logger.debug({ progressId: input.progressId }, "Updating reading progress entry");

          const updatedProgress = await tx.readingProgress.update({
            where: { id: input.progressId },
            data: { progress: input.newProgress, comments: input.comments },
          });

          if (!nextReadingProgressInstance) {
            ctx.logger.debug(
              {
                progressId: input.progressId,
                bookId: readingProgress.bookId,
                newBookProgress: input.newProgress,
              },
              "This is the most recent progress entry, updating book progress",
            );

            await tx.book.update({
              where: { id: readingProgress.bookId },
              data: { progress: input.newProgress },
            });
          } else {
            ctx.logger.debug(
              {
                progressId: input.progressId,
                bookId: readingProgress.bookId,
                nextProgressId: nextReadingProgressInstance.id,
              },
              "Not the most recent entry, skipping book progress update",
            );
          }

          return updatedProgress;
        } catch (error) {
          updateProgressTimer.end({ success: false });
          ctx.logger.error(
            { error, readingProgressId: readingProgress.id },
            "Transaction failed during reading progress update",
          );
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to update reading progress",
            cause: error,
          });
        }
      });
      updateProgressTimer.end({ success: true });

      ctx.logger.info(
        {
          progressId: input.progressId,
          bookId: readingProgress.bookId,
          oldProgress: readingProgress.progress,
          newProgress: updatedProgress.progress,
          commentsUpdated: input.comments !== undefined,
          oldComments: readingProgress.comments,
          newComments: updatedProgress.comments,
        },
        "Reading progress instance updated successfully",
      );

      return { updatedProgress };
    }),

  getRecentReadingProgress: authedProcedure
    .input(
      z.object({
        sinceDays: z.number().int().positive().max(90).default(14),
        includePrivate: z.boolean().default(false),
      }),
    )
    .query(async ({ ctx, input }) => {
      const sinceDate = subDays(new Date(), input.sinceDays);

      const recentProgress = await ctx.db.readingProgress.findMany({
        where: { userId: ctx.currentUser.id, createdAt: { gte: sinceDate } },
        include: {
          book: {
            select: {
              id: true,
              title: true,
              pageCount: true,
              finishedAt: true,
              status: true,
              ...PRIVACY_SELECT,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      });

      // Feeds the dashboard pages widgets: private reading counts only when the toggle asks for it (ADR 0007).
      return input.includePrivate ? recentProgress : recentProgress.filter((entry) => !isBookPrivate(entry.book));
    }),
});
