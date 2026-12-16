import { TRPCError } from "@trpc/server";
import { subDays } from "date-fns";
import z from "zod";

import type { Book, ReadingProgress } from "@/generated/prisma/client";
import { isBookPrivate, PRIVACY_SELECT } from "@/lib/book";
import { performanceLogger } from "@/lib/common/logger";
import { historyEntryDeletionRefusal } from "@/lib/reading/history-entry-deletion";
import { CREDIT_BASELINE_WHERE, READING_ROW_WHERE } from "@/lib/reading/progress-kind";
import { stateBeforeRestart } from "@/lib/reading/restart-undo";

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
            dnfAt?: null;
          } = {
            progress,
          };

          if (progress === 100) {
            updateData.status = "READ";
            // Re-finishing a READ book keeps its original finish date (#26).
            if (!(book.status === "READ" && book.finishedAt)) {
              updateData.finishedAt = new Date();
            }
            // Finishing a DNF book means it was resumed: dnfAt only exists while DNF (ADR 0001).
            if (book.status === "DNF") {
              updateData.dnfAt = null;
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

      const bookHistory = await ctx.db.readingProgress.findMany({
        where: { bookId: readingProgressToDelete.bookId, userId: ctx.currentUser.id },
        select: { id: true, kind: true, progress: true, createdAt: true },
      });
      const refusal = historyEntryDeletionRefusal(readingProgressToDelete, {
        bookStatus: readingProgressToDelete.book.status,
        history: bookHistory,
      });
      if (refusal) {
        ctx.logger.warn(
          { readingProgressId, kind: readingProgressToDelete.kind, bookStatus: readingProgressToDelete.book.status },
          "Refused to delete reading history entry",
        );
        throw new TRPCError({ code: "CONFLICT", message: refusal });
      }

      const deleteReadingProgressTransactionTimer = performanceLogger(
        "DB: Transaction - Delete ReadingProgress / Update Book Progress",
        1000,
        ctx.logger,
      );

      deleteReadingProgressTransactionTimer.start();
      try {
        await ctx.db.$transaction(async (tx) => {
          await tx.readingProgress.delete({
            where: { id: readingProgressId },
          });

          // What deleting does to the book depends on the entry's kind (ADR 0006).
          switch (readingProgressToDelete.kind) {
            case "ABANDONMENT":
              // A marker records no reading: the book's progress and status stay as they are.
              return;
            case "RESTART": {
              // The deletion rules only allow the book's latest entry, so undoing puts the book back as it was
              // before the Restart, DNF again with its original abandonment when that came right before it.
              const before = stateBeforeRestart(readingProgressToDelete, bookHistory);
              await tx.book.update({
                where: { id: readingProgressToDelete.bookId },
                data: {
                  progress: before.progress,
                  status: before.status,
                  ...(before.startedAt && { startedAt: before.startedAt }),
                  // dnfAt mirrors the latest Abandonment while the column exists (retired in #116)
                  dnfAt: before.abandonedAt,
                },
              });
              return;
            }
            case "PROGRESS":
              break;
          }

          // A Restart brings progress back to 0, so the book's progress comes from the attempt after it only
          const latestRestart = await tx.readingProgress.findFirst({
            where: { bookId: readingProgressToDelete.bookId, userId: ctx.currentUser.id, kind: "RESTART" },
            orderBy: { createdAt: "desc" },
          });
          const latestReadingProgress = await tx.readingProgress.findFirst({
            where: {
              bookId: readingProgressToDelete.bookId,
              userId: ctx.currentUser.id,
              ...READING_ROW_WHERE,
              ...(latestRestart && { createdAt: { gt: latestRestart.createdAt } }),
            },
            orderBy: { progress: "desc" },
          });

          const updateData: { progress: number; status?: "TO_READ" } = {
            progress: latestReadingProgress?.progress ?? 0,
          };
          // A restarted book stays Reading at the Restart's 0
          if (
            !latestReadingProgress &&
            !latestRestart &&
            readingProgressToDelete.book.status !== "DNF" &&
            readingProgressToDelete.book.status !== "READ"
          ) {
            updateData.status = "TO_READ";
          }

          await tx.book.update({
            where: { id: readingProgressToDelete.bookId },
            data: updateData,
          });
        });
        deleteReadingProgressTransactionTimer.end({ success: true });
      } catch (error) {
        deleteReadingProgressTransactionTimer.end({ success: false });
        ctx.logger.error({ error, readingProgressId: readingProgressToDelete.id }, "Failed to delete reading progress");
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to delete reading progress",
          cause: error,
        });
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
        nextReadingProgressInstance.kind !== "RESTART" &&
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
    .input(z.object({ sinceDays: z.number().int().positive().max(90).default(14) }))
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

      // Feeds the dashboard pages widgets, where private reading never counts (ADR 0003).
      return recentProgress.filter((entry) => !isBookPrivate(entry.book));
    }),
});
