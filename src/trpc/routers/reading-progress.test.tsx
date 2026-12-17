import { subDays } from "date-fns";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";

import type { PrismaClient, ReadingProgress } from "@/generated/prisma/client";
import {
  createFakeBook,
  createFakeReadingProgress,
  createFakeReadingProgressWithBook,
  createMockCaller,
} from "@/lib/test-utils";

import { readingProgressRouter } from "./reading-progress";

/** The parts of a `readingProgress.findFirst` lookup the procedures use around a Restart. */
interface ProgressLookup {
  where: {
    kind?: ReadingProgress["kind"] | { in: ReadingProgress["kind"][] };
    createdAt?: { lt?: Date; gt?: Date };
  };
  orderBy?: { createdAt?: "asc" | "desc"; progress?: "asc" | "desc" };
}

/** A `findFirst` that answers each lookup like the database would, over `history`. */
const findFirstIn =
  (history: ReadingProgress[]) =>
  ({ where, orderBy }: ProgressLookup): Promise<ReadingProgress | null> => {
    const { kind, createdAt } = where;
    const matches = history.filter(
      (entry) =>
        (kind === undefined || (typeof kind === "string" ? kind === entry.kind : kind.in.includes(entry.kind))) &&
        (createdAt?.lt === undefined || entry.createdAt < createdAt.lt) &&
        (createdAt?.gt === undefined || entry.createdAt > createdAt.gt),
    );
    const direction = (order: "asc" | "desc"): number => (order === "asc" ? 1 : -1);
    const sorted = matches.toSorted((a, b) =>
      orderBy?.progress
        ? (a.progress - b.progress) * direction(orderBy.progress)
        : (a.createdAt.getTime() - b.createdAt.getTime()) * direction(orderBy?.createdAt ?? "asc"),
    );
    return Promise.resolve(sorted[0] ?? null);
  };

describe("readingProgressRouter", () => {
  describe("createReadingProgressInstance", () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });
    it("creates reading progress when book exists and user owns it", async () => {
      const { caller, mockDb } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({
        id: 1,
        userId: "test-user-123",
        progress: 50,
      });
      const fakeReadingProgress = createFakeReadingProgress({
        bookId: 1,
        progress: 80,
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            create: vi.fn().mockResolvedValue(fakeReadingProgress),
          },
          book: {
            update: vi.fn().mockResolvedValue({ ...fakeBook, progress: 80 }),
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      const result = await caller.createReadingProgressInstance({
        bookId: 1,
        newProgress: 80,
      });

      expect(result.readingProgress.progress).toBe(80);
      expect(result.updatedBook.progress).toBe(80);
      expect(mockDb.book.findUnique).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    it("throws error when book does not exist", async () => {
      const { caller, mockDb, mockLogger } = createMockCaller(readingProgressRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(null);

      await expect(caller.createReadingProgressInstance({ bookId: 999, newProgress: 80 })).rejects.toThrow();

      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it("throws error when user does not own the book", async () => {
      const { caller, mockDb, mockLogger } = createMockCaller(readingProgressRouter);

      const bookOwnedByOther = createFakeBook({
        id: 1,
        userId: "other-user", // Different user!
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(bookOwnedByOther);

      await expect(
        caller.createReadingProgressInstance({
          bookId: 1,
          newProgress: 55,
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it("calculates progress from newPagesRead when provided", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 0, pageCount: 100 });

      const pagesRead = 50;
      const calculatedProgress = Math.floor((pagesRead / (fakeBook.pageCount ?? 1)) * 100);

      const fakeReadingProgress = createFakeReadingProgress({
        bookId: fakeBook.id,
        progress: calculatedProgress,
      });
      const updatedBook = createFakeBook({
        ...fakeBook,
        progress: calculatedProgress,
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            create: vi.fn().mockResolvedValue(fakeReadingProgress),
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      const result = await caller.createReadingProgressInstance({
        bookId: fakeBook.id,
        newPagesRead: pagesRead,
      });

      expect(result.readingProgress.progress).toBe(50);
      expect(result.updatedBook.progress).toBe(50);
    });

    it("uses newProgress directly when provided", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 0, pageCount: null });

      const fakeReadingProgress = createFakeReadingProgress({
        bookId: fakeBook.id,
        progress: 50,
      });
      const updatedBook = createFakeBook({
        ...fakeBook,
        progress: 50,
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            create: vi.fn().mockResolvedValue(fakeReadingProgress),
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      const result = await caller.createReadingProgressInstance({
        bookId: fakeBook.id,
        newProgress: 50,
      });

      expect(result.readingProgress.progress).toBe(50);
      expect(result.updatedBook.progress).toBe(50);
    });

    it("prefers newProgress over newPagesRead when both provided", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 0, pageCount: 100 });

      const newProgress = 50;
      const newPagesRead = 75;
      const calculatedProgress = Math.floor((newPagesRead / (fakeBook.pageCount ?? 1)) * 100); // 75

      const updatedBook = createFakeBook({
        ...fakeBook,
        progress: newProgress,
      });
      const fakeReadingProgress = createFakeReadingProgress({
        bookId: fakeBook.id,
        progress: newProgress,
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.$transaction).mockImplementation((callback) => {
        const fakeTxClient = {
          readingProgress: {
            create: vi.fn().mockResolvedValue(fakeReadingProgress),
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as PrismaClient;

        return callback(fakeTxClient);
      });

      const result = await caller.createReadingProgressInstance({
        bookId: fakeBook.id,
        newProgress,
        newPagesRead,
      });

      expect(result.readingProgress.progress).toBe(newProgress);
      expect(result.readingProgress.progress).not.toBe(calculatedProgress);
      expect(result.updatedBook.progress).toBe(newProgress);
      expect(result.updatedBook.progress).not.toBe(calculatedProgress);
    });

    it("throws error when neither newProgress nor newPagesRead provided", async () => {
      const { caller, mockLogger } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook();

      await expect(caller.createReadingProgressInstance({ bookId: fakeBook.id })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      expect(mockLogger.error).toHaveBeenCalled();
    });

    it("throws error when new progress <= current book progress", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(readingProgressRouter);

      const currentProgress = 50;
      const fakeBook = createFakeBook({ progress: currentProgress });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      await expect(
        caller.createReadingProgressInstance({
          bookId: fakeBook.id,
          newProgress: currentProgress,
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(mockLogger.warn).toHaveBeenCalled();

      vi.clearAllMocks();
      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      await expect(
        caller.createReadingProgressInstance({
          bookId: fakeBook.id,
          newProgress: currentProgress - 1,
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it("accepts progress below the earlier attempt's after a Restart", async () => {
      const { caller, mockDb } = createMockCaller(readingProgressRouter);
      // A restarted book is Reading at 0, whatever the attempt before the Restart reached
      const restartedBook = createFakeBook({ id: 1, status: "READING", progress: 0 });
      vi.mocked(mockDb.book.findUnique).mockResolvedValue(restartedBook);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) =>
        callback({
          readingProgress: { create: vi.fn().mockResolvedValue(createFakeReadingProgress({ progress: 10 })) },
          book: { update: vi.fn().mockResolvedValue({ ...restartedBook, progress: 10 }) },
        } as unknown as PrismaClient),
      );

      const result = await caller.createReadingProgressInstance({ bookId: 1, newProgress: 10 });

      expect(result.updatedBook.progress).toBe(10);
    });

    it("marks the book READ with finishedAt when progress reaches 100%", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({
        status: "READING",
        progress: 50,
        finishedAt: null,
      });
      const updatedBook = createFakeBook({
        status: "READ",
        progress: 100,
        finishedAt: new Date(),
      });
      const fakeReadingProgress = createFakeReadingProgress({
        bookId: fakeBook.id,
        progress: 100,
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      let fakeTxClient;
      vi.mocked(mockDb.$transaction).mockImplementation((callback) => {
        fakeTxClient = {
          readingProgress: {
            create: vi.fn().mockResolvedValue(fakeReadingProgress),
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as PrismaClient;

        return callback(fakeTxClient);
      });

      const result = await caller.createReadingProgressInstance({
        bookId: fakeBook.id,
        newProgress: 100,
      });

      expect(result.updatedBook.progress).toBe(100);
      expect(result.updatedBook.status).toBe("READ");
      expect(result.updatedBook.finishedAt).toBeInstanceOf(Date);
      expect(fakeTxClient!.book.update).toHaveBeenCalledWith({
        data: { progress: 100, status: "READ", finishedAt: expect.any(Date) },
        where: { id: fakeBook.id },
      });
    });

    it("finishes a DNF book whose progress reaches 100% with no other change to the book", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ status: "DNF", progress: 40 });
      const update = vi.fn().mockResolvedValue({ ...fakeBook, status: "READ", progress: 100 });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) =>
        callback({
          readingProgress: { create: vi.fn().mockResolvedValue(createFakeReadingProgress({ progress: 100 })) },
          book: { update },
        } as unknown as PrismaClient),
      );

      await caller.createReadingProgressInstance({ bookId: fakeBook.id, newProgress: 100 });

      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { progress: 100, status: "READ", finishedAt: expect.any(Date) } }),
      );
    });

    it("keeps the existing finishedAt when progress on an already READ book reaches 100%", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ status: "READ", progress: 80, finishedAt: new Date("2025-06-01T08:00:00Z") });
      const update = vi.fn().mockResolvedValue({ ...fakeBook, progress: 100 });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) =>
        callback({
          readingProgress: { create: vi.fn().mockResolvedValue(createFakeReadingProgress({ progress: 100 })) },
          book: { update },
        } as unknown as PrismaClient),
      );

      await caller.createReadingProgressInstance({ bookId: fakeBook.id, newProgress: 100 });

      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.not.objectContaining({ finishedAt: expect.anything() }) }),
      );
    });
  });
  describe("getProgressHistory", () => {
    beforeEach(() => vi.clearAllMocks());

    it("returns all progress entries for a book owned by user in chronological order", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook();
      const fakeReadingProgress = createFakeReadingProgress();
      const expectedResult = [fakeReadingProgress];

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue(expectedResult);

      const result = await caller.getProgressHistory(fakeBook.id);

      expect(result.readingProgressHistory).toEqual(expectedResult);
      expect(mockDb.readingProgress.findMany).toHaveBeenCalledWith({
        where: { bookId: fakeBook.id, userId: mockUser.id },
        orderBy: { createdAt: "asc" },
      });
    });

    it("throws an error when book not found", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(null);

      await expect(caller.getProgressHistory(1)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("throws error when user doesn't own book", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ userId: "other-user" });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      await expect(caller.getProgressHistory(fakeBook.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it("returns empty array when no progress recorded yet", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook();

      const expectedResult: ReadingProgress[] = [];

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue(expectedResult);

      const result = await caller.getProgressHistory(fakeBook.id);

      expect(result.readingProgressHistory).toEqual(expectedResult);
    });
  });
  describe("getAllReadingProgress", () => {
    beforeEach(() => vi.clearAllMocks());

    it("returns all reading progress entries for authenticated user", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeReadingProgress = createFakeReadingProgress();
      const fakeReadingProgress2 = createFakeReadingProgress();

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([fakeReadingProgress, fakeReadingProgress2]);

      const result = await caller.getAllReadingProgress();

      expect(result.allProgress).toEqual([fakeReadingProgress, fakeReadingProgress2]);
    });
    it("includes book data (page count) with each progress entry", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeReadingProgressWithBook = createFakeReadingProgressWithBook();

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([fakeReadingProgressWithBook]);

      const result = await caller.getAllReadingProgress();

      expect(result.allProgress[0].book).toMatchObject({
        pageCount: expect.any(Number),
        id: expect.any(Number),
        title: expect.any(String),
      });
    });
    it("returns entries in chronological order (oldest to newest)", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const olderFakeReadingProgress = createFakeReadingProgress({
        createdAt: subDays(new Date(), 1),
      });
      const newerFakeReadingProgress = createFakeReadingProgress({
        createdAt: new Date(),
      });

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([
        olderFakeReadingProgress,
        newerFakeReadingProgress,
      ]);

      const result = await caller.getAllReadingProgress();

      expect(mockDb.readingProgress.findMany).toHaveBeenCalledWith({
        where: expect.any(Object),
        include: expect.any(Object),
        orderBy: { createdAt: "asc" },
      });
      expect(result.allProgress).toEqual([olderFakeReadingProgress, newerFakeReadingProgress]);
    });
    it("returns empty array for users with no reading history", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);

      const result = await caller.getAllReadingProgress();

      expect(result.allProgress).toEqual([]);
    });
    it("only returns progress entries owned by requesting user", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(readingProgressRouter);

      const ownedReadingProgress = createFakeReadingProgress({
        userId: mockUser.id,
      });

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([ownedReadingProgress]);

      const result = await caller.getAllReadingProgress();

      expect(result.allProgress).toEqual([ownedReadingProgress]);
      expect(mockDb.readingProgress.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: mockUser.id } }),
      );
    });
    it("includes progress from all books (not just one book)", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ id: 1 });
      const otherBook = createFakeBook({ id: 2 });

      const readingProgress = createFakeReadingProgressWithBook({
        bookId: fakeBook.id,
      });
      const otherReadingProgress = createFakeReadingProgressWithBook({
        bookId: otherBook.id,
      });

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([readingProgress, otherReadingProgress]);

      const result = await caller.getAllReadingProgress();

      expect(result.allProgress).toHaveLength(2);
      expect(mockDb.readingProgress.findMany).toHaveBeenCalledWith({
        where: { userId: expect.any(String) },
        include: expect.any(Object),
        orderBy: expect.any(Object),
      });
    });
  });
  describe("deleteReadingProgressInstance", () => {
    beforeEach(() => vi.clearAllMocks());

    it("deletes reading progress entry successfully", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook();
      const fakeReadingProgress = createFakeReadingProgressWithBook({
        bookId: fakeBook.id,
        book: fakeBook,
      });

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(fakeReadingProgress);

      const mockDelete = vi.fn().mockResolvedValue(fakeReadingProgress);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            delete: mockDelete,
            findFirst: vi.fn().mockResolvedValue(null),
            findMany: vi.fn().mockResolvedValue([fakeReadingProgress]),
          },
          book: {
            findUnique: vi.fn().mockResolvedValue({ status: fakeBook.status }),
            update: vi.fn().mockResolvedValue(fakeBook),
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      await caller.deleteReadingProgressInstance(fakeReadingProgress.id);

      expect(mockDelete).toHaveBeenCalledWith({
        where: { id: fakeReadingProgress.id },
      });
    });

    it("throws NOT_FOUND when the entry is gone by the time the deletion runs", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook();
      const fakeReadingProgress = createFakeReadingProgressWithBook({ bookId: fakeBook.id, book: fakeBook });
      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(fakeReadingProgress);

      const mockDelete = vi.fn();
      vi.mocked(mockDb.$transaction).mockImplementation((callback) =>
        callback({
          readingProgress: { delete: mockDelete, findMany: vi.fn().mockResolvedValue([]) },
          book: { findUnique: vi.fn().mockResolvedValue({ status: fakeBook.status }), update: vi.fn() },
        } as unknown as PrismaClient),
      );

      await expect(caller.deleteReadingProgressInstance(fakeReadingProgress.id)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("recalculates book progress to highest remaining entry after deletion", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 50 });
      const firstReadingProgress = createFakeReadingProgressWithBook({
        id: "first",
        progress: 25,
        createdAt: subDays(new Date(), 1),
        bookId: fakeBook.id,
        book: fakeBook,
      });
      const secondReadingProgress = createFakeReadingProgressWithBook({
        id: "second",
        progress: 50,
        createdAt: new Date(),
        bookId: fakeBook.id,
        book: fakeBook,
      });

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(secondReadingProgress);

      const mockUpdate = vi.fn().mockResolvedValue({ ...fakeBook, progress: 25 });
      vi.mocked(mockDb.$transaction).mockImplementation((callback) => {
        const fakeTxClient = {
          readingProgress: {
            delete: vi.fn().mockResolvedValue(secondReadingProgress),
            findFirst: vi.fn().mockResolvedValue(firstReadingProgress),
            findMany: vi.fn().mockResolvedValue([firstReadingProgress, secondReadingProgress]),
          },
          book: {
            findUnique: vi.fn().mockResolvedValue({ status: fakeBook.status }),
            update: mockUpdate,
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      await caller.deleteReadingProgressInstance(secondReadingProgress.id);

      expect(mockUpdate).toHaveBeenCalledWith({
        where: { id: fakeBook.id },
        data: { progress: 25 },
      });
    });

    it("recalculates book progress from logged progress only, never from an Abandonment entry", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ status: "DNF", progress: 50 });
      const earlier = createFakeReadingProgress({
        id: "earlier",
        progress: 30,
        bookId: fakeBook.id,
        createdAt: new Date("2025-01-01T12:00:00Z"),
      });
      const deleted = createFakeReadingProgressWithBook({
        id: "deleted",
        progress: 50,
        bookId: fakeBook.id,
        book: fakeBook,
        createdAt: new Date("2025-02-01T12:00:00Z"),
      });
      const abandonment = createFakeReadingProgress({
        id: "abandoned",
        progress: 50,
        kind: "ABANDONMENT",
        bookId: fakeBook.id,
        createdAt: new Date("2025-03-01T12:00:00Z"),
      });
      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(deleted);

      const update = vi.fn();
      vi.mocked(mockDb.$transaction).mockImplementation((callback) =>
        callback({
          readingProgress: {
            delete: vi.fn().mockResolvedValue(deleted),
            findMany: vi.fn().mockResolvedValue([earlier, deleted, abandonment]),
          },
          book: { findUnique: vi.fn().mockResolvedValue({ status: fakeBook.status }), update },
        } as unknown as PrismaClient),
      );

      await caller.deleteReadingProgressInstance(deleted.id);

      expect(update.mock.calls[0][0].data.progress).toBe(earlier.progress);
    });

    it("sets book progress to 0 when last entry is deleted", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 50, status: "READ" });
      const fakeReadingProgress = createFakeReadingProgressWithBook({
        progress: 50,
        bookId: fakeBook.id,
        book: fakeBook,
      });

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(fakeReadingProgress);

      const mockUpdate = vi.fn().mockResolvedValue({ ...fakeBook, progress: 0 });
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            delete: vi.fn().mockResolvedValue(fakeReadingProgress),
            findFirst: vi.fn().mockResolvedValue(null), // No remaining entries
            findMany: vi.fn().mockResolvedValue([fakeReadingProgress]),
          },
          book: {
            findUnique: vi.fn().mockResolvedValue({ status: fakeBook.status }),
            update: mockUpdate,
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      await caller.deleteReadingProgressInstance(fakeReadingProgress.id);

      expect(mockUpdate).toHaveBeenCalledWith({
        where: { id: fakeBook.id },
        data: { progress: 0 },
      });
    });

    it("sets status to TO_READ when last entry is deleted (if book status is not DNF or READ)", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 50, status: "READING" });
      const fakeReadingProgress = createFakeReadingProgressWithBook({
        progress: 50,
        bookId: fakeBook.id,
        book: fakeBook,
      });

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(fakeReadingProgress);

      const mockUpdate = vi.fn().mockResolvedValue({ ...fakeBook, progress: 0, status: "TO_READ" });
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            delete: vi.fn().mockResolvedValue(fakeReadingProgress),
            findFirst: vi.fn().mockResolvedValue(null), // No remaining entries
            findMany: vi.fn().mockResolvedValue([fakeReadingProgress]),
          },
          book: {
            findUnique: vi.fn().mockResolvedValue({ status: fakeBook.status }),
            update: mockUpdate,
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      await caller.deleteReadingProgressInstance(fakeReadingProgress.id);

      expect(mockUpdate).toHaveBeenCalledWith({
        where: { id: fakeBook.id },
        data: { progress: 0, status: "TO_READ" },
      });
    });

    describe("after a Restart", () => {
      const restartedBook = createFakeBook({ status: "READING", progress: 10 });
      const beforeRestart = createFakeReadingProgress({
        id: "before",
        bookId: restartedBook.id,
        progress: 60,
        createdAt: new Date("2025-03-01T12:00:00Z"),
      });
      const restart = createFakeReadingProgress({
        id: "restart",
        bookId: restartedBook.id,
        progress: 0,
        kind: "RESTART",
        createdAt: new Date("2025-04-01T12:00:00Z"),
      });
      const afterRestart = createFakeReadingProgressWithBook({
        id: "after",
        bookId: restartedBook.id,
        book: restartedBook,
        progress: 10,
        createdAt: new Date("2025-04-03T12:00:00Z"),
      });

      /** Answers each lookup like the database would, given which entries remain after the delete. */
      const deleteAfterRestart = async (remaining: ReadingProgress[]): Promise<ReturnType<typeof vi.fn>> => {
        const { mockDb, caller } = createMockCaller(readingProgressRouter);
        vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(afterRestart);
        const update = vi.fn();
        vi.mocked(mockDb.$transaction).mockImplementation((callback) =>
          callback({
            readingProgress: {
              delete: vi.fn().mockResolvedValue(afterRestart),
              findFirst: findFirstIn(remaining),
              findMany: vi.fn().mockResolvedValue([...remaining, afterRestart]),
            },
            book: { findUnique: vi.fn().mockResolvedValue({ status: restartedBook.status }), update },
          } as unknown as PrismaClient),
        );

        await caller.deleteReadingProgressInstance(afterRestart.id);
        return update;
      };

      it("puts the book's progress back to the Restart's zero, not the earlier attempt's", async () => {
        const update = await deleteAfterRestart([beforeRestart, restart]);

        expect(update.mock.calls[0][0].data.progress).toBe(0);
      });

      it("keeps a restarted book Reading when its only logged progress is deleted", async () => {
        const update = await deleteAfterRestart([restart]);

        expect(update.mock.calls[0][0].data.status).toBeUndefined();
      });
    });

    describe("deleting an Abandonment entry", () => {
      const olderAbandonmentAt = new Date("2024-06-01T12:00:00Z");
      const latestAbandonmentAt = new Date("2025-03-01T12:00:00Z");

      const setUp = (
        status: "DNF" | "READING",
        deletedAt: Date,
        statusWhenDeleting: "DNF" | "READING" = status,
      ): {
        caller: ReturnType<typeof readingProgressRouter.createCaller>;
        deleted: ReadingProgress;
        deleteEntry: Mock;
        updateBook: Mock;
      } => {
        const { mockDb, caller } = createMockCaller(readingProgressRouter);
        const fakeBook = createFakeBook({ status, progress: 40 });
        const abandonment = (id: string, createdAt: Date): ReadingProgress =>
          createFakeReadingProgress({ id, bookId: fakeBook.id, kind: "ABANDONMENT", progress: 40, createdAt });
        const history = [abandonment("older", olderAbandonmentAt), abandonment("latest", latestAbandonmentAt)];
        const deleted = history.find((entry) => entry.createdAt === deletedAt) ?? history[0];

        vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(
          createFakeReadingProgressWithBook({ ...deleted, book: fakeBook }),
        );
        const deleteEntry = vi.fn().mockResolvedValue(deleted);
        const updateBook = vi.fn();
        vi.mocked(mockDb.$transaction).mockImplementation((callback) =>
          callback({
            readingProgress: {
              delete: deleteEntry,
              findFirst: vi.fn().mockResolvedValue(null),
              findMany: vi.fn().mockResolvedValue(history),
            },
            book: { findUnique: vi.fn().mockResolvedValue({ status: statusWhenDeleting }), update: updateBook },
          } as unknown as PrismaClient),
        );

        return { caller, deleted, deleteEntry, updateBook };
      };

      it("deletes the latest Abandonment of a book that is no longer DNF", async () => {
        const { caller, deleted, deleteEntry } = setUp("READING", latestAbandonmentAt);

        await caller.deleteReadingProgressInstance(deleted.id);

        expect(deleteEntry).toHaveBeenCalledWith({ where: { id: deleted.id } });
      });

      it("leaves the book itself untouched", async () => {
        const { caller, deleted, updateBook } = setUp("READING", latestAbandonmentAt);

        await caller.deleteReadingProgressInstance(deleted.id);

        expect(updateBook).not.toHaveBeenCalled();
      });

      it("refuses to delete the latest Abandonment of a DNF book with a message saying why", async () => {
        const { caller, deleted } = setUp("DNF", latestAbandonmentAt);

        await expect(caller.deleteReadingProgressInstance(deleted.id)).rejects.toMatchObject({
          code: "CONFLICT",
          message: expect.stringMatching(/DNF/),
        });
      });

      it("refuses to delete the latest Abandonment of a book that turned DNF before the deletion ran", async () => {
        const { caller, deleted } = setUp("READING", latestAbandonmentAt, "DNF");

        await expect(caller.deleteReadingProgressInstance(deleted.id)).rejects.toMatchObject({ code: "CONFLICT" });
      });

      it("keeps the latest Abandonment of a DNF book when refusing", async () => {
        const { caller, deleted, deleteEntry } = setUp("DNF", latestAbandonmentAt);

        await caller.deleteReadingProgressInstance(deleted.id).catch(() => undefined);

        expect(deleteEntry).not.toHaveBeenCalled();
      });

      it("deletes an older Abandonment of a DNF book", async () => {
        const { caller, deleted, deleteEntry } = setUp("DNF", olderAbandonmentAt);

        await caller.deleteReadingProgressInstance(deleted.id);

        expect(deleteEntry).toHaveBeenCalledWith({ where: { id: deleted.id } });
      });
    });

    describe("undoing a Restart", () => {
      const firstProgressAt = new Date("2025-01-10T12:00:00Z");
      const abandonedAt = new Date("2025-03-01T12:00:00Z");
      const restartedAt = new Date("2025-05-01T12:00:00Z");

      const firstProgress = createFakeReadingProgress({ id: "first", progress: 20, createdAt: firstProgressAt });
      const laterProgress = createFakeReadingProgress({
        id: "later",
        progress: 45,
        createdAt: new Date("2025-02-10T12:00:00Z"),
      });
      const abandonment = createFakeReadingProgress({
        id: "abandoned",
        progress: 60,
        kind: "ABANDONMENT",
        createdAt: abandonedAt,
      });
      const restart = createFakeReadingProgress({
        id: "restart",
        progress: 0,
        kind: "RESTART",
        createdAt: restartedAt,
      });

      const setUp = (
        history: ReadingProgress[],
      ): {
        caller: ReturnType<typeof readingProgressRouter.createCaller>;
        createEntry: Mock;
        deleteEntry: Mock;
        updateBook: Mock;
      } => {
        const { mockDb, caller } = createMockCaller(readingProgressRouter);
        const restartedBook = createFakeBook({ status: "READING", progress: 0, startedAt: restartedAt });
        const bookHistory = history.map((entry) => ({ ...entry, bookId: restartedBook.id }));

        vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(
          createFakeReadingProgressWithBook({
            ...(history.findLast((entry) => entry.kind === "RESTART") ?? restart),
            bookId: restartedBook.id,
            book: restartedBook,
          }),
        );
        const createEntry = vi.fn();
        const deleteEntry = vi.fn().mockResolvedValue(restart);
        const updateBook = vi.fn();
        vi.mocked(mockDb.$transaction).mockImplementation((callback) =>
          callback({
            readingProgress: {
              create: createEntry,
              delete: deleteEntry,
              findFirst: findFirstIn(bookHistory),
              findMany: vi.fn().mockResolvedValue(bookHistory),
            },
            book: { findUnique: vi.fn().mockResolvedValue({ status: restartedBook.status }), update: updateBook },
          } as unknown as PrismaClient),
        );

        return { caller, createEntry, deleteEntry, updateBook };
      };

      it("deletes a Restart that is the book's latest entry", async () => {
        const { caller, deleteEntry } = setUp([firstProgress, laterProgress, restart]);

        await caller.deleteReadingProgressInstance(restart.id);

        expect(deleteEntry).toHaveBeenCalledWith({ where: { id: restart.id } });
      });

      it("restores the book's progress to the entry before the Restart", async () => {
        const { caller, updateBook } = setUp([firstProgress, laterProgress, restart]);

        await caller.deleteReadingProgressInstance(restart.id);

        expect(updateBook.mock.calls[0][0].data.progress).toBe(laterProgress.progress);
      });

      it("leaves the book Reading when the Restart follows logged progress", async () => {
        const { caller, updateBook } = setUp([firstProgress, laterProgress, restart]);

        await caller.deleteReadingProgressInstance(restart.id);

        expect(updateBook.mock.calls[0][0].data.status).toBe("READING");
      });

      it("leaves a book restarted from DNF Reading", async () => {
        const { caller, updateBook } = setUp([firstProgress, laterProgress, abandonment, restart]);

        await caller.deleteReadingProgressInstance(restart.id);

        expect(updateBook.mock.calls[0][0].data.status).toBe("READING");
      });

      it("restores a book restarted from DNF to the progress of its last progress entry before the Restart", async () => {
        const { caller, updateBook } = setUp([firstProgress, laterProgress, abandonment, restart]);

        await caller.deleteReadingProgressInstance(restart.id);

        expect(updateBook.mock.calls[0][0].data.progress).toBe(laterProgress.progress);
      });

      it("restores zero progress when the Restart directly follows an earlier Restart", async () => {
        const previousRestart = createFakeReadingProgress({
          id: "previous-restart",
          progress: 0,
          kind: "RESTART",
          createdAt: new Date("2025-04-01T12:00:00Z"),
        });
        const { caller, updateBook } = setUp([firstProgress, laterProgress, previousRestart, restart]);

        await caller.deleteReadingProgressInstance(restart.id);

        expect(updateBook.mock.calls[0][0].data.progress).toBe(0);
      });

      it("keeps the Abandonments before the Restart", async () => {
        const { caller, deleteEntry } = setUp([firstProgress, laterProgress, abandonment, restart]);

        await caller.deleteReadingProgressInstance(restart.id);

        expect(deleteEntry.mock.calls).toEqual([[{ where: { id: restart.id } }]]);
      });

      it("records no new Abandonment when a book restarted from DNF is undone", async () => {
        const { caller, createEntry } = setUp([firstProgress, laterProgress, abandonment, restart]);

        await caller.deleteReadingProgressInstance(restart.id);

        expect(createEntry).not.toHaveBeenCalled();
      });

      it("restores the book's start date to the start of the attempt the Restart ended", async () => {
        const { caller, updateBook } = setUp([firstProgress, laterProgress, restart]);

        await caller.deleteReadingProgressInstance(restart.id);

        expect(updateBook.mock.calls[0][0].data.startedAt).toEqual(firstProgressAt);
      });

      it("refuses to delete a Restart with progress logged after it", async () => {
        const afterRestart = createFakeReadingProgress({
          id: "after",
          progress: 5,
          createdAt: new Date("2025-05-02T12:00:00Z"),
        });
        const { caller } = setUp([firstProgress, restart, afterRestart]);

        await expect(caller.deleteReadingProgressInstance(restart.id)).rejects.toMatchObject({ code: "CONFLICT" });
      });

      it("keeps a Restart with progress logged after it when refusing", async () => {
        const afterRestart = createFakeReadingProgress({
          id: "after",
          progress: 5,
          createdAt: new Date("2025-05-02T12:00:00Z"),
        });
        const { caller, deleteEntry } = setUp([firstProgress, restart, afterRestart]);

        await caller.deleteReadingProgressInstance(restart.id).catch(() => undefined);

        expect(deleteEntry).not.toHaveBeenCalled();
      });
    });

    it("throws NOT_FOUND when progress entry doesn't exist", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(readingProgressRouter);

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(null);

      await expect(caller.deleteReadingProgressInstance("nonexistent-id")).rejects.toMatchObject({ code: "NOT_FOUND" });

      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it("throws FORBIDDEN when user doesn't own the book", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ userId: "other-user" });
      const fakeReadingProgress = createFakeReadingProgressWithBook({
        bookId: fakeBook.id,
        book: fakeBook,
      });

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(fakeReadingProgress);

      await expect(caller.deleteReadingProgressInstance(fakeReadingProgress.id)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });

      expect(mockLogger.warn).toHaveBeenCalled();
    });
  });

  describe("updateReadingProgressInstance", () => {
    beforeEach(() => vi.clearAllMocks());

    it.each(["ABANDONMENT", "RESTART"] as const)("refuses to edit a %s marker", async (kind) => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);
      const fakeBook = createFakeBook({ progress: 50 });
      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(
        createFakeReadingProgressWithBook({ progress: 50, kind, bookId: fakeBook.id, book: fakeBook }),
      );
      vi.mocked(mockDb.readingProgress.findFirst).mockResolvedValue(null);

      await expect(
        caller.updateReadingProgressInstance({ progressId: "marker", newProgress: 60 }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("leaves a marker unchanged when refusing to edit it", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);
      const fakeBook = createFakeBook({ progress: 50 });
      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(
        createFakeReadingProgressWithBook({ progress: 50, kind: "ABANDONMENT", bookId: fakeBook.id, book: fakeBook }),
      );
      vi.mocked(mockDb.readingProgress.findFirst).mockResolvedValue(null);

      await caller.updateReadingProgressInstance({ progressId: "marker", newProgress: 60 }).catch(() => undefined);

      expect(mockDb.$transaction).not.toHaveBeenCalled();
    });

    it("updates progress entry successfully", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 50 });
      const fakeReadingProgress = createFakeReadingProgressWithBook({
        progress: 50,
        bookId: fakeBook.id,
        book: fakeBook,
      });
      const updatedReadingProgress = { ...fakeReadingProgress, progress: 75 };

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(fakeReadingProgress);
      vi.mocked(mockDb.readingProgress.findFirst).mockResolvedValue(null); // No previous or next

      const mockUpdate = vi.fn().mockResolvedValue(updatedReadingProgress);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            update: mockUpdate,
          },
          book: {
            update: vi.fn().mockResolvedValue({ ...fakeBook, progress: 75 }),
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      await caller.updateReadingProgressInstance({
        progressId: fakeReadingProgress.id,
        newProgress: 75,
      });

      expect(mockUpdate).toHaveBeenCalledWith({
        where: { id: fakeReadingProgress.id },
        data: { progress: 75, comments: undefined },
      });
    });

    it("updates comments without changing progress", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 50 });
      const fakeReadingProgress = createFakeReadingProgressWithBook({
        progress: 50,
        bookId: fakeBook.id,
        book: fakeBook,
      });
      const updatedReadingProgress = {
        ...fakeReadingProgress,
        comments: "Updated comment",
      };

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(fakeReadingProgress);
      vi.mocked(mockDb.readingProgress.findFirst).mockResolvedValue(null);

      const mockUpdate = vi.fn().mockResolvedValue(updatedReadingProgress);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            update: mockUpdate,
          },
          book: {
            update: vi.fn().mockResolvedValue(fakeBook),
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      await caller.updateReadingProgressInstance({
        progressId: fakeReadingProgress.id,
        newProgress: 50,
        comments: "Updated comment",
      });

      expect(mockUpdate).toHaveBeenCalledWith({
        where: { id: fakeReadingProgress.id },
        data: { progress: 50, comments: "Updated comment" },
      });
    });

    it("updates book progress when editing the most recent entry", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 50 });
      const fakeReadingProgress = createFakeReadingProgressWithBook({
        progress: 50,
        bookId: fakeBook.id,
        book: fakeBook,
      });

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(fakeReadingProgress);
      // No next entry means this is the most recent
      vi.mocked(mockDb.readingProgress.findFirst).mockResolvedValue(null);

      const mockBookUpdate = vi.fn().mockResolvedValue({ ...fakeBook, progress: 75 });
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            update: vi.fn().mockResolvedValue({ ...fakeReadingProgress, progress: 75 }),
          },
          book: {
            update: mockBookUpdate,
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      await caller.updateReadingProgressInstance({
        progressId: fakeReadingProgress.id,
        newProgress: 75,
      });

      expect(mockBookUpdate).toHaveBeenCalledWith({
        where: { id: fakeBook.id },
        data: { progress: 75 },
      });
    });

    it("does not update book progress when editing an older entry", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 75 });
      const olderReadingProgress = createFakeReadingProgressWithBook({
        progress: 50,
        createdAt: subDays(new Date(), 1),
        bookId: fakeBook.id,
        book: fakeBook,
      });
      const newerReadingProgress = createFakeReadingProgress({
        progress: 75,
        createdAt: new Date(),
        bookId: fakeBook.id,
      });

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(olderReadingProgress);
      vi.mocked(mockDb.readingProgress.findFirst)
        .mockResolvedValueOnce(null) // No previous entry
        .mockResolvedValueOnce(newerReadingProgress); // Has next entry

      const mockBookUpdate = vi.fn();
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            update: vi.fn().mockResolvedValue({ ...olderReadingProgress, progress: 60 }),
          },
          book: {
            update: mockBookUpdate,
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      await caller.updateReadingProgressInstance({
        progressId: olderReadingProgress.id,
        newProgress: 60,
      });

      expect(mockBookUpdate).not.toHaveBeenCalled();
    });

    it("rejects progress below previous entry's progress", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 75 });
      const previousReadingProgress = createFakeReadingProgress({
        progress: 50,
        createdAt: subDays(new Date(), 1),
        bookId: fakeBook.id,
      });
      const currentReadingProgress = createFakeReadingProgressWithBook({
        progress: 75,
        createdAt: new Date(),
        bookId: fakeBook.id,
        book: fakeBook,
      });

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(currentReadingProgress);
      vi.mocked(mockDb.readingProgress.findFirst)
        .mockResolvedValueOnce(previousReadingProgress) // Previous entry
        .mockResolvedValueOnce(null); // No next entry

      await expect(
        caller.updateReadingProgressInstance({
          progressId: currentReadingProgress.id,
          newProgress: 40, // Below previous entry's 50
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });

      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it("checks an edit against neighbouring logged progress and Restarts, never against an Abandonment entry", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ status: "DNF", progress: 50 });
      const edited = createFakeReadingProgressWithBook({ progress: 50, bookId: fakeBook.id, book: fakeBook });
      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(edited);
      vi.mocked(mockDb.readingProgress.findFirst).mockResolvedValue(null);
      vi.mocked(mockDb.$transaction).mockResolvedValue(edited);

      await caller.updateReadingProgressInstance({ progressId: edited.id, newProgress: 55 }).catch(() => undefined);

      expect(vi.mocked(mockDb.readingProgress.findFirst).mock.calls.map(([args]) => args?.where?.kind)).toEqual([
        { in: ["PROGRESS", "RESTART"] },
        { in: ["PROGRESS", "RESTART"] },
      ]);
    });

    it("rejects progress above next entry's progress", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 75 });
      const currentReadingProgress = createFakeReadingProgressWithBook({
        progress: 50,
        createdAt: subDays(new Date(), 1),
        bookId: fakeBook.id,
        book: fakeBook,
      });
      const nextReadingProgress = createFakeReadingProgress({
        progress: 75,
        createdAt: new Date(),
        bookId: fakeBook.id,
      });

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(currentReadingProgress);
      vi.mocked(mockDb.readingProgress.findFirst)
        .mockResolvedValueOnce(null) // No previous entry
        .mockResolvedValueOnce(nextReadingProgress); // Has next entry

      await expect(
        caller.updateReadingProgressInstance({
          progressId: currentReadingProgress.id,
          newProgress: 80, // Above next entry's 75
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });

      expect(mockLogger.warn).toHaveBeenCalled();
    });

    describe("around a Restart", () => {
      const restartedBook = createFakeBook({ status: "READING", progress: 10 });
      const beforeRestart = createFakeReadingProgressWithBook({
        id: "before",
        bookId: restartedBook.id,
        book: restartedBook,
        progress: 60,
        createdAt: new Date("2025-03-01T12:00:00Z"),
      });
      const restart = createFakeReadingProgress({
        id: "restart",
        bookId: restartedBook.id,
        progress: 0,
        kind: "RESTART",
        createdAt: new Date("2025-04-01T12:00:00Z"),
      });
      const afterRestart = createFakeReadingProgressWithBook({
        id: "after",
        bookId: restartedBook.id,
        book: restartedBook,
        progress: 10,
        createdAt: new Date("2025-04-03T12:00:00Z"),
      });
      /** Edits an entry, answering each neighbour lookup like the database would for `history`. */
      const editEntry = async (
        edited: typeof afterRestart,
        newProgress: number,
        history: ReadingProgress[] = [beforeRestart, restart, afterRestart],
      ): Promise<{ result: Promise<unknown>; bookUpdate: ReturnType<typeof vi.fn> }> => {
        const { mockDb, caller } = createMockCaller(readingProgressRouter);
        vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(edited);
        vi.mocked(mockDb.readingProgress.findFirst).mockImplementation(
          findFirstIn(history) as unknown as typeof mockDb.readingProgress.findFirst,
        );
        const bookUpdate = vi.fn();
        vi.mocked(mockDb.$transaction).mockImplementation((callback) =>
          callback({
            readingProgress: { update: vi.fn().mockResolvedValue({ ...edited, progress: newProgress }) },
            book: { update: bookUpdate },
          } as unknown as PrismaClient),
        );

        const result = caller.updateReadingProgressInstance({ progressId: edited.id, newProgress });
        await result.catch(() => undefined);
        return { result, bookUpdate };
      };

      it("accepts an edit of the first entry after a Restart below the earlier attempt's progress", async () => {
        const { result } = await editEntry(afterRestart, 15);

        await expect(result).resolves.toBeDefined();
      });

      it("accepts an edit of the last entry before a Restart above the Restart's zero", async () => {
        const { result } = await editEntry(beforeRestart, 65);

        await expect(result).resolves.toBeDefined();
      });

      it("leaves the book's progress alone when an entry before a Restart is edited", async () => {
        // Nothing logged since the Restart, so the edited entry is the book's latest logged progress
        const { bookUpdate } = await editEntry(beforeRestart, 65, [beforeRestart, restart]);

        expect(bookUpdate).not.toHaveBeenCalled();
      });
    });

    it("throws NOT_FOUND when progress entry doesn't exist", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(readingProgressRouter);

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(null);

      await expect(
        caller.updateReadingProgressInstance({
          progressId: "nonexistent-id",
          newProgress: 50,
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });

      expect(mockLogger.warn).toHaveBeenCalled();
    });

    it("throws FORBIDDEN when user doesn't own the book", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ userId: "other-user" });
      const fakeReadingProgress = createFakeReadingProgressWithBook({
        bookId: fakeBook.id,
        book: fakeBook,
      });

      vi.mocked(mockDb.readingProgress.findUnique).mockResolvedValue(fakeReadingProgress);

      await expect(
        caller.updateReadingProgressInstance({
          progressId: fakeReadingProgress.id,
          newProgress: 50,
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });

      expect(mockLogger.warn).toHaveBeenCalled();
    });
  });

  describe("Edge Cases", () => {
    beforeEach(() => vi.clearAllMocks());

    it("handles very large page counts", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const largePageCountBook = createFakeBook({
        progress: 0,
        pageCount: 15000,
      });

      const pagesRead = 1500; // 10% of a 15,000 page book
      const expectedProgress = Math.floor((pagesRead / (largePageCountBook.pageCount ?? 1)) * 100); // 10

      const fakeReadingProgress = createFakeReadingProgress({
        bookId: largePageCountBook.id,
        progress: expectedProgress,
      });
      const updatedBook = createFakeBook({
        ...largePageCountBook,
        progress: expectedProgress,
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(largePageCountBook);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            create: vi.fn().mockResolvedValue(fakeReadingProgress),
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as PrismaClient;
        return callback(fakeTxClient);
      });

      const result = await caller.createReadingProgressInstance({
        bookId: largePageCountBook.id,
        newPagesRead: pagesRead,
      });

      expect(result.readingProgress.progress).toBe(expectedProgress);
      expect(result.updatedBook.progress).toBe(expectedProgress);
    });

    it("handles progress updates happening rapidly in succession", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 0, pageCount: 100 });

      // Each rapid update should succeed because we're mocking the database
      // and updating the mock state between calls
      const progressValues = [25, 50, 75];

      for (const progress of progressValues) {
        const currentBook = createFakeBook({
          ...fakeBook,
          progress: progress - 25, // Previous progress
        });
        const fakeReadingProgress = createFakeReadingProgress({
          bookId: fakeBook.id,
          progress,
        });
        const updatedBook = createFakeBook({ ...fakeBook, progress });

        vi.mocked(mockDb.book.findUnique).mockResolvedValue(currentBook);
        vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
          const fakeTxClient = {
            readingProgress: {
              create: vi.fn().mockResolvedValue(fakeReadingProgress),
            },
            book: {
              update: vi.fn().mockResolvedValue(updatedBook),
            },
          } as unknown as PrismaClient;
          return callback(fakeTxClient);
        });

        const result = await caller.createReadingProgressInstance({
          bookId: fakeBook.id,
          newProgress: progress,
        });

        expect(result.readingProgress.progress).toBe(progress);
        expect(result.updatedBook.progress).toBe(progress);
      }

      // Verify all three updates were processed
      expect(mockDb.$transaction).toHaveBeenCalledTimes(3);
    });

    it("throws an error when newPagesRead exceeds the book's pageCount", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({ progress: 0, pageCount: 100 });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      // Trying to record 150 pages read on a 100-page book (150% progress)
      await expect(
        caller.createReadingProgressInstance({
          bookId: fakeBook.id,
          newPagesRead: 150,
        }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });

      expect(mockLogger.warn).toHaveBeenCalled();
    });
  });

  describe("getRecentReadingProgress", () => {
    beforeEach(() => vi.clearAllMocks());

    it("returns only progress entries from the default recent window", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook();
      const recentProgress = [
        createFakeReadingProgressWithBook({
          book: fakeBook,
          createdAt: subDays(new Date(), 5),
        }),
        createFakeReadingProgressWithBook({
          book: fakeBook,
          createdAt: subDays(new Date(), 10),
        }),
      ];

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue(recentProgress);

      await caller.getRecentReadingProgress({});

      expect(mockDb.readingProgress.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: mockUser.id,
            createdAt: { gte: expect.any(Date) },
          },
          orderBy: { createdAt: "asc" },
        }),
      );
    });

    it("leaves out progress on Private Books", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const publicEntry = createFakeReadingProgressWithBook({
        id: "public-entry",
        book: createFakeBook({ id: 1, privacyMode: "PUBLIC" }),
        createdAt: subDays(new Date(), 2),
      });
      const privateEntry = createFakeReadingProgressWithBook({
        id: "private-entry",
        book: createFakeBook({ id: 2, privacyMode: "PRIVATE" }),
        createdAt: subDays(new Date(), 1),
      });

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([publicEntry, privateEntry]);

      const result = await caller.getRecentReadingProgress({});

      expect(result.map((entry) => entry.id)).toEqual(["public-entry"]);
    });

    it("accepts custom sinceDays parameter", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(readingProgressRouter);

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);

      await caller.getRecentReadingProgress({ sinceDays: 7 });

      const call = vi.mocked(mockDb.readingProgress.findMany).mock.calls[0][0];
      expect(call?.where?.userId).toBe(mockUser.id);
      expect(call?.where?.createdAt).toBeDefined();
    });

    it("returns empty array when no recent progress exists", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);

      const result = await caller.getRecentReadingProgress({});

      expect(result).toEqual([]);
    });

    it("includes book data with each entry", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      const fakeBook = createFakeBook({
        id: 1,
        title: "Test Book",
        pageCount: 300,
      });
      const progressWithBook = createFakeReadingProgressWithBook({
        book: fakeBook,
      });

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([progressWithBook]);

      const result = await caller.getRecentReadingProgress({});

      expect(result[0].book).toBeDefined();
      expect(result[0].book.title).toBe("Test Book");
      expect(result[0].book.pageCount).toBe(300);
    });

    it("orders results by createdAt ascending", async () => {
      const { mockDb, caller } = createMockCaller(readingProgressRouter);

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);

      await caller.getRecentReadingProgress({});

      expect(mockDb.readingProgress.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { createdAt: "asc" },
        }),
      );
    });

    it("only returns entries for current user", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(readingProgressRouter);

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);

      await caller.getRecentReadingProgress({});

      expect(mockDb.readingProgress.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: mockUser.id,
          }),
        }),
      );
    });
  });
});
