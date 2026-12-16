import { subDays } from "date-fns";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Prisma } from "@/generated/prisma/client";
import type { ReadStatus } from "@/generated/prisma/enums";
import {
  createAuthorSort,
  createTitleSort,
  notPrivateBookWhere,
  PRIVACY_GENRES_INCLUDE,
  withEffectivePrivacy,
} from "@/lib/book";
import { VALIDATION_LIMITS } from "@/lib/constants";
import { createFakeBook, createFakeReadingProgress, createFakeUser, createMockCaller } from "@/lib/test-utils";

import { bookRouter } from "./book";

const { mockDel } = vi.hoisted(() => ({ mockDel: vi.fn() }));

vi.mock("@vercel/blob", () => ({
  del: mockDel,
  put: vi.fn(),
}));

describe("bookRouter", () => {
  describe("createBook", () => {
    beforeEach(() => vi.clearAllMocks());

    it("creates book successfully with valid data", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      const fakeBookData = {
        title: "Test Book",
        author: "Test Author",
        publishedYear: 2026,
      };

      const createdBook = createFakeBook(fakeBookData);

      vi.mocked(mockDb.book.create).mockResolvedValue(createdBook);
      vi.mocked(mockDb.book.findFirst).mockResolvedValue(null);

      const result = await caller.createBook(fakeBookData);

      expect(result.book).toEqual(createdBook);
    });

    it("detects duplicate series position via P2002 constraint", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      vi.mocked(mockDb.series.upsert).mockResolvedValue({
        id: "series-id-1",
        name: "Test Series",
        nameSort: "test series",
        userId: "test-user-123",
      });
      vi.mocked(mockDb.book.create).mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Unique constraint", {
          code: "P2002",
          clientVersion: "5.0.0",
          batchRequestIdx: undefined,
          meta: undefined,
        }),
      );

      await expect(
        caller.createBook({
          title: "New Book 2",
          author: "Test Author",
          publishedYear: 2026,
          series: "Test Series",
          seriesIndex: 1,
        }),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("detects duplicate ISBN (same ISBN + user)", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      const prevBookData = {
        isbn: "9781789993448",
      };
      const prevBook = createFakeBook(prevBookData);

      const newBookData = {
        title: "New Book 2",
        author: "Test Author",
        publishedYear: 2026,
        isbn: "9781789993448",
      };

      vi.mocked(mockDb.book.findFirst).mockResolvedValue(prevBook);

      await expect(caller.createBook(newBookData)).rejects.toMatchObject({
        code: "CONFLICT",
      });
    });

    it("creates book with READ status when alreadyRead is true", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      const finishedAt = new Date("2024-06-01T12:00:00");
      const startedAt = new Date("2024-05-01T12:00:00");

      const bookData = {
        title: "Old Book",
        author: "Test Author",
        publishedYear: 2020,
        alreadyRead: true as const,
        finishedAt,
        startedAt,
        rating: 4,
      };

      const createdBook = createFakeBook({
        title: bookData.title,
        status: "READ" as ReadStatus,
        progress: 100,
        finishedAt,
        startedAt,
        rating: 4,
      });

      vi.mocked(mockDb.book.create).mockResolvedValue(createdBook);
      vi.mocked(mockDb.book.findFirst).mockResolvedValue(null);

      await caller.createBook(bookData);

      const createCall = vi.mocked(mockDb.book.create).mock.calls[0][0];
      expect(createCall.data.status).toBe("READ");
      expect(createCall.data.progress).toBe(100);
      expect(createCall.data.finishedAt).toEqual(finishedAt);
      expect(createCall.data.startedAt).toEqual(startedAt);
      expect(createCall.data.rating).toBe(4);
    });

    it("creates book with null startedAt and rating when only finishedAt is provided", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      const finishedAt = new Date("2024-06-01T12:00:00");

      const bookData = {
        title: "Old Book",
        author: "Test Author",
        publishedYear: 2020,
        alreadyRead: true as const,
        finishedAt,
      };

      const createdBook = createFakeBook({
        status: "READ" as ReadStatus,
        progress: 100,
        finishedAt,
        startedAt: null,
        rating: null,
      });

      vi.mocked(mockDb.book.create).mockResolvedValue(createdBook);
      vi.mocked(mockDb.book.findFirst).mockResolvedValue(null);

      await caller.createBook(bookData);

      const createCall = vi.mocked(mockDb.book.create).mock.calls[0][0];
      expect(createCall.data.status).toBe("READ");
      expect(createCall.data.startedAt).toBeNull();
      expect(createCall.data.rating).toBeNull();
    });

    it("does not set status when alreadyRead is absent", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      const bookData = {
        title: "Future Book",
        author: "Test Author",
        publishedYear: 2026,
      };

      const createdBook = createFakeBook({
        ...bookData,
        status: "TO_READ" as ReadStatus,
      });

      vi.mocked(mockDb.book.create).mockResolvedValue(createdBook);
      vi.mocked(mockDb.book.findFirst).mockResolvedValue(null);

      await caller.createBook(bookData);

      const createCall = vi.mocked(mockDb.book.create).mock.calls[0][0];
      expect(createCall.data.status).toBeUndefined();
    });
  });
  describe("updateReadingStatus", () => {
    beforeEach(() => vi.clearAllMocks());

    it("updates status to READ with finishedAt set and progress at 100%", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const originalBook = createFakeBook({
        status: "READING" as ReadStatus,
        finishedAt: null,
        progress: 50,
      });
      const updatedBook = createFakeBook({
        status: "READ" as ReadStatus,
        finishedAt: new Date(),
        progress: 100,
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(originalBook);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as typeof mockDb;
        return callback(fakeTxClient);
      });

      const result = await caller.updateReadingStatus({
        bookId: originalBook.id,
        newStatus: "READ",
      });

      expect(result.updatedBook.status).toEqual("READ");
      expect(result.updatedBook.finishedAt).toBeInstanceOf(Date);
      expect(result.updatedBook.progress).toEqual(100);
    });

    it("updates status to READING with startedAt set", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const originalBook = createFakeBook({
        status: "TO_READ" as ReadStatus,
        startedAt: null,
      });
      const updatedBook = createFakeBook({
        status: "READING" as ReadStatus,
        startedAt: new Date(),
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(originalBook);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: vi.fn(),
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as typeof mockDb;
        return callback(fakeTxClient);
      });

      const result = await caller.updateReadingStatus({
        bookId: originalBook.id,
        newStatus: "READING",
      });

      expect(result.updatedBook.status).toEqual("READING");
      expect(result.updatedBook.startedAt).toBeInstanceOf(Date);
    });

    it("creates initial 0% ReadingProgress entry when status changes to READING", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({ status: "TO_READ" });
      const updatedBook = createFakeBook({
        status: "READING",
        id: fakeBook.id,
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      const mockCreate = vi.fn();
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            findFirst: vi.fn().mockResolvedValue(null),
            create: mockCreate,
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as typeof mockDb;
        return callback(fakeTxClient);
      });

      await caller.updateReadingStatus({
        bookId: fakeBook.id,
        newStatus: "READING",
      });

      expect(mockCreate).toHaveBeenCalledWith({
        data: { bookId: fakeBook.id, userId: expect.any(String), progress: 0 },
      });
    });

    it("looks for an existing 0% baseline among logged progress only, never among Abandonment entries", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({ status: "DNF", progress: 0 });
      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      const findFirst = vi.fn().mockResolvedValue(null);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) =>
        callback({
          readingProgress: { findFirst, create: vi.fn() },
          book: { update: vi.fn().mockResolvedValue({ ...fakeBook, status: "READING" }) },
        } as unknown as typeof mockDb),
      );

      await caller.updateReadingStatus({ bookId: fakeBook.id, newStatus: "READING" });

      expect(findFirst).toHaveBeenCalledWith({ where: { bookId: fakeBook.id, progress: 0, kind: "PROGRESS" } });
    });

    it("does not create duplicate 0% ReadingProgress entry if one already exists", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({ status: "TO_READ" });
      const updatedBook = createFakeBook({
        status: "READING",
        id: fakeBook.id,
      });
      const zeroReadingProgress = createFakeReadingProgress({
        bookId: fakeBook.id,
        progress: 0,
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      const mockCreate = vi.fn();
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            findFirst: vi.fn().mockResolvedValue(zeroReadingProgress),
            create: mockCreate,
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as typeof mockDb;
        return callback(fakeTxClient);
      });

      await caller.updateReadingStatus({
        bookId: fakeBook.id,
        newStatus: "READING",
      });

      expect(mockCreate).not.toHaveBeenCalled();
    });

    it("updates status to TO_READ (resets progress/startedAt/finishedAt)", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const originalBook = createFakeBook({
        status: "READING" as ReadStatus,
        progress: 25,
        startedAt: new Date(),
      });
      const updatedBook = createFakeBook({
        status: "TO_READ" as ReadStatus,
        progress: 0,
        startedAt: null,
        finishedAt: null,
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(originalBook);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            deleteMany: vi.fn().mockResolvedValue({ count: 2 }),
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as typeof mockDb;
        return callback(fakeTxClient);
      });

      const result = await caller.updateReadingStatus({
        bookId: originalBook.id,
        newStatus: "TO_READ",
      });

      expect(result.updatedBook.status).toEqual("TO_READ");
      expect(result.updatedBook.startedAt).toEqual(null);
      expect(result.updatedBook.progress).toEqual(0);
    });

    it("deletes all ReadingProgress entries when status changes to TO_READ", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({ status: "READING", progress: 50 });
      const updatedBook = createFakeBook({ status: "TO_READ", progress: 0 });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      const mockDeleteMany = vi.fn().mockResolvedValue({ count: 3 });
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            deleteMany: mockDeleteMany,
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as typeof mockDb;
        return callback(fakeTxClient);
      });

      await caller.updateReadingStatus({
        bookId: fakeBook.id,
        newStatus: "TO_READ",
      });

      expect(mockDeleteMany).toHaveBeenCalledWith({
        where: { bookId: fakeBook.id },
      });
    });

    it("deletes all ReadingProgress entries when status changes to READ_NEXT", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({ status: "READING", progress: 50 });
      const updatedBook = createFakeBook({ status: "READ_NEXT", progress: 0 });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      const mockDeleteMany = vi.fn().mockResolvedValue({ count: 3 });
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        const fakeTxClient = {
          readingProgress: {
            deleteMany: mockDeleteMany,
          },
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as typeof mockDb;
        return callback(fakeTxClient);
      });

      await caller.updateReadingStatus({
        bookId: fakeBook.id,
        newStatus: "READ_NEXT",
      });

      expect(mockDeleteMany).toHaveBeenCalledWith({
        where: { bookId: fakeBook.id },
      });
    });

    it("throws error when book not found", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(null);

      await expect(caller.updateReadingStatus({ bookId: 999, newStatus: "READ" })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("throws error when user doesn't own book", async () => {
      const fakeOwner = createFakeUser({ id: "1" });
      const fakeRequester = createFakeUser({ id: "2" });
      const { mockDb, caller } = createMockCaller(bookRouter, {
        userId: fakeRequester.id,
      });

      const fakeBook = createFakeBook({ userId: fakeOwner.id });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      await expect(
        caller.updateReadingStatus({
          bookId: fakeBook.id,
          newStatus: "READING",
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    describe("status dates", () => {
      const finishedAt = new Date("2025-09-12T19:00:00Z");
      const dnfAt = new Date("2025-10-03T08:00:00Z");

      function mockStatusTransaction(
        mockDb: ReturnType<typeof createMockCaller>["mockDb"],
        book: ReturnType<typeof createFakeBook>,
      ): ReturnType<typeof vi.fn> {
        const update = vi.fn().mockResolvedValue(book);
        vi.mocked(mockDb.book.findUnique).mockResolvedValue(book);
        vi.mocked(mockDb.$transaction).mockImplementation(async (callback) =>
          callback({
            book: { update },
            readingProgress: {
              findFirst: vi.fn().mockResolvedValue(null),
              create: vi.fn(),
              deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
            },
          } as unknown as typeof mockDb),
        );
        return update;
      }

      it("rejects moving a READ book to DNF with BAD_REQUEST", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        mockStatusTransaction(mockDb, createFakeBook({ status: "READ", finishedAt, progress: 100 }));

        await expect(caller.updateReadingStatus({ bookId: 1, newStatus: "DNF" })).rejects.toMatchObject({
          code: "BAD_REQUEST",
        });
      });

      it("leaves a READ book unchanged when moving it to DNF is rejected", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        const update = mockStatusTransaction(mockDb, createFakeBook({ status: "READ", finishedAt, progress: 100 }));

        await caller.updateReadingStatus({ bookId: 1, newStatus: "DNF" }).catch(() => undefined);

        expect(update).not.toHaveBeenCalled();
      });

      it("clears finishedAt when a READ book moves to READING", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        const update = mockStatusTransaction(mockDb, createFakeBook({ status: "READ", finishedAt, progress: 100 }));

        await caller.updateReadingStatus({ bookId: 1, newStatus: "READING" });

        expect(update).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ finishedAt: null }) }),
        );
      });

      it("keeps the existing finishedAt when READ is re-submitted for a READ book", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        const update = mockStatusTransaction(mockDb, createFakeBook({ status: "READ", finishedAt, progress: 100 }));

        await caller.updateReadingStatus({ bookId: 1, newStatus: "READ" });

        expect(update.mock.calls[0][0].data).not.toHaveProperty("finishedAt");
      });

      it("keeps the existing dnfAt when DNF is re-submitted for a DNF book", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        const update = mockStatusTransaction(mockDb, createFakeBook({ status: "DNF", dnfAt, progress: 30 }));

        await caller.updateReadingStatus({ bookId: 1, newStatus: "DNF" });

        expect(update.mock.calls[0][0].data).not.toHaveProperty("dnfAt");
      });

      it("clears dnfAt when a DNF book moves to READING", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        const update = mockStatusTransaction(mockDb, createFakeBook({ status: "DNF", dnfAt, progress: 30 }));

        await caller.updateReadingStatus({ bookId: 1, newStatus: "READING" });

        expect(update).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ dnfAt: null }) }),
        );
      });
    });

    describe("abandonment history", () => {
      function mockAbandonmentTransaction(
        mockDb: ReturnType<typeof createMockCaller>["mockDb"],
        book: ReturnType<typeof createFakeBook>,
      ): { update: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> } {
        const update = vi.fn().mockResolvedValue(book);
        const create = vi.fn();
        vi.mocked(mockDb.book.findUnique).mockResolvedValue(book);
        vi.mocked(mockDb.$transaction).mockImplementation(async (callback) =>
          callback({
            book: { update },
            readingProgress: {
              findFirst: vi.fn().mockResolvedValue(null),
              create,
              deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
            },
          } as unknown as typeof mockDb),
        );
        return { update, create };
      }

      it("records one Abandonment entry carrying the book's progress when a Reading book is marked DNF", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        const { create } = mockAbandonmentTransaction(mockDb, createFakeBook({ status: "READING", progress: 30 }));

        await caller.updateReadingStatus({ bookId: 1, newStatus: "DNF" });

        expect(create.mock.calls).toEqual([
          [{ data: expect.objectContaining({ bookId: 1, progress: 30, kind: "ABANDONMENT" }) }],
        ]);
      });

      it("dates the Abandonment entry to the book's abandonment date", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        const { update, create } = mockAbandonmentTransaction(
          mockDb,
          createFakeBook({ status: "READING", progress: 30 }),
        );

        await caller.updateReadingStatus({ bookId: 1, newStatus: "DNF" });

        expect(create.mock.calls[0][0].data.createdAt).toEqual(update.mock.calls[0][0].data.dnfAt);
      });

      it("records no Abandonment entry when DNF is re-submitted for a DNF book", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        const { create } = mockAbandonmentTransaction(
          mockDb,
          createFakeBook({ status: "DNF", dnfAt: new Date("2025-10-03T08:00:00Z"), progress: 30 }),
        );

        await caller.updateReadingStatus({ bookId: 1, newStatus: "DNF" });

        expect(create).not.toHaveBeenCalled();
      });
    });
  });

  describe("restartBook", () => {
    beforeEach(() => vi.clearAllMocks());

    function mockRestartTransaction(
      mockDb: ReturnType<typeof createMockCaller>["mockDb"],
      book: ReturnType<typeof createFakeBook>,
    ): {
      update: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      deleteMany: ReturnType<typeof vi.fn>;
      deleteOne: ReturnType<typeof vi.fn>;
    } {
      const update = vi.fn().mockImplementation(({ data }) => Promise.resolve({ ...book, ...data }));
      const create = vi.fn();
      const deleteMany = vi.fn();
      const deleteOne = vi.fn();
      vi.mocked(mockDb.book.findUnique).mockResolvedValue(book);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) =>
        callback({
          book: { update },
          readingProgress: { create, deleteMany, delete: deleteOne },
        } as unknown as typeof mockDb),
      );
      return { update, create, deleteMany, deleteOne };
    }

    it.each(["DNF", "READING"] as const)("makes a %s book Reading at 0%%", async (status) => {
      const { mockDb, caller } = createMockCaller(bookRouter);
      mockRestartTransaction(mockDb, createFakeBook({ status, progress: 60 }));

      const { updatedBook } = await caller.restartBook({ bookId: 1 });

      expect({ status: updatedBook.status, progress: updatedBook.progress }).toEqual({
        status: "READING",
        progress: 0,
      });
    });

    it("records a Restart entry carrying 0 progress", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);
      const { create } = mockRestartTransaction(mockDb, createFakeBook({ status: "DNF", progress: 60 }));

      await caller.restartBook({ bookId: 1 });

      expect(create.mock.calls).toEqual([
        [{ data: expect.objectContaining({ bookId: 1, progress: 0, kind: "RESTART" }) }],
      ]);
    });

    it("dates the book's start to the Restart", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);
      const { update, create } = mockRestartTransaction(
        mockDb,
        createFakeBook({ status: "READING", progress: 60, startedAt: new Date("2024-01-01T12:00:00Z") }),
      );

      await caller.restartBook({ bookId: 1 });

      expect(update.mock.calls[0][0].data.startedAt).toEqual(create.mock.calls[0][0].data.createdAt);
    });

    it.each(["DNF", "READING"] as const)("keeps every earlier entry of a %s book", async (status) => {
      const { mockDb, caller } = createMockCaller(bookRouter);
      const { deleteMany, deleteOne } = mockRestartTransaction(mockDb, createFakeBook({ status, progress: 60 }));

      await caller.restartBook({ bookId: 1 });

      expect([...deleteMany.mock.calls, ...deleteOne.mock.calls]).toEqual([]);
    });

    it.each(["READ", "TO_READ", "READ_NEXT"] as const)("refuses to restart a %s book", async (status) => {
      const { mockDb, caller } = createMockCaller(bookRouter);
      mockRestartTransaction(mockDb, createFakeBook({ status, progress: status === "READ" ? 100 : 0 }));

      await expect(caller.restartBook({ bookId: 1 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("records nothing when the restart is refused", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);
      const { create, update } = mockRestartTransaction(mockDb, createFakeBook({ status: "READ", progress: 100 }));

      await caller.restartBook({ bookId: 1 }).catch(() => undefined);

      expect([...create.mock.calls, ...update.mock.calls]).toEqual([]);
    });
  });

  describe("updatePageCount", () => {
    beforeEach(() => vi.clearAllMocks());

    it("updates page count successfully", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const originalBookData = { pageCount: 100 };
      const originalBook = createFakeBook(originalBookData);

      const updatedBookData = { pageCount: 200 };
      const updatedBook = createFakeBook(updatedBookData);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(originalBook);
      vi.mocked(mockDb.book.update).mockResolvedValue(updatedBook);

      const result = await caller.updatePageCount({
        bookId: originalBook.id,
        newPageCount: updatedBook.pageCount ?? 0,
      });

      expect(result.pageCount).toEqual(updatedBook.pageCount);
      expect(mockDb.book.update).toHaveBeenCalledWith({
        data: { pageCount: updatedBook.pageCount },
        where: { id: originalBook.id },
      });
    });

    it("throws error when book not found", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(null);

      await expect(caller.updatePageCount({ bookId: 1, newPageCount: 100 })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("throws an error when user doesn't own book", async () => {
      const fakeOwner = createFakeUser({ id: "1" });
      const fakeRequester = createFakeUser({ id: "2" });

      const { mockDb, caller, mockLogger } = createMockCaller(bookRouter, {
        userId: fakeRequester.id,
      });

      const fakeBook = createFakeBook({ userId: fakeOwner.id });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      await expect(caller.updatePageCount({ bookId: fakeBook.id, newPageCount: 100 })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(mockLogger.warn).toHaveBeenCalled();
    });
  });
  describe("getBook", () => {
    beforeEach(() => vi.clearAllMocks());

    it("returns book when user owns it", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook();

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      const result = await caller.getBook(fakeBook.id);

      expect(result.book).toEqual(withEffectivePrivacy(fakeBook));
    });
    it("returns the book's effective privacy", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({ genres: [{ name: "Erotica", isPrivate: true }] });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      const result = await caller.getBook(fakeBook.id);

      expect(result.book.privacy).toEqual({ isPrivate: true, privateGenre: "Erotica" });
    });
    it("throws FORBIDDEN when user doesn't own book", async () => {
      const fakeOwner = createFakeUser({ id: "1" });
      const fakeRequester = createFakeUser({ id: "2" });
      const { mockDb, caller, mockLogger } = createMockCaller(bookRouter, {
        userId: fakeRequester.id,
      });

      const fakeBook = createFakeBook({ userId: fakeOwner.id });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      await expect(caller.getBook(fakeBook.id)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(mockLogger.warn).toHaveBeenCalled();
    });
    it("throws NOT_FOUND when book doesn't exist", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(null);

      await expect(caller.getBook(1)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });
  });
  describe("getBooks", () => {
    const baseQuery = {
      include: { series: true, ...PRIVACY_GENRES_INCLUDE },
      orderBy: [{ titleSort: "asc" }, { id: "asc" }],
      take: VALIDATION_LIMITS.BOOKS_QUERY_DEFAULT,
      skip: 0,
    };

    // The where-clause condition a book matches when any linked Genre's name contains the search.
    const genreMatch = (search: string): Prisma.BookWhereInput => ({
      genres: { some: { name: { contains: search, mode: "insensitive" } } },
    });

    beforeEach(() => vi.clearAllMocks());

    it("returns all books when no filters applied", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook1Data = {
        title: "Book 1",
      };
      const fakeBook2Data = {
        title: "Book 2",
      };
      const fakeBook1 = createFakeBook(fakeBook1Data);
      const fakeBook2 = createFakeBook(fakeBook2Data);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook1, fakeBook2]);

      const result = await caller.getBooks();

      expect(result.books).toEqual([withEffectivePrivacy(fakeBook1), withEffectivePrivacy(fakeBook2)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith({
        where: { userId: fakeBook1.userId },
        ...baseQuery,
      });
    });

    it("returns each book's effective privacy", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const privateBook = createFakeBook({ id: 1, privacyMode: "PRIVATE" });
      const publicBook = createFakeBook({ id: 2 });

      vi.mocked(mockDb.book.findMany).mockResolvedValue([privateBook, publicBook]);

      const result = await caller.getBooks();

      expect(result.books.map((book) => book.privacy.isPrivate)).toEqual([true, false]);
    });

    it("filters by status (READING, READ, TO_READ)", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook1 = createFakeBook({ status: "READING" });

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook1]);

      const result = await caller.getBooks({ status: "READING" });

      expect(result.books).toEqual([withEffectivePrivacy(fakeBook1)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith({
        where: {
          userId: fakeBook1.userId,
          status: "READING",
        },
        ...baseQuery,
      });
    });

    it("filters by search term", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({
        title: "The filter should pick up this book",
      });

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook]);

      const result = await caller.getBooks({ search: "filter" });

      expect(result.books).toEqual([withEffectivePrivacy(fakeBook)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith({
        where: {
          userId: fakeBook.userId,
          OR: [
            { title: { contains: "filter", mode: "insensitive" } },
            { author: { contains: "filter", mode: "insensitive" } },
            { series: { name: { contains: "filter", mode: "insensitive" } } },
            { isbn: { contains: "filter", mode: "insensitive" } },
            genreMatch("filter"),
          ],
        },
        ...baseQuery,
      });
    });

    it("sorts by title ascending", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook1 = createFakeBook({ title: "Book 1" });
      const fakeBook2 = createFakeBook({ title: "Book 2" });

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook1, fakeBook2]);

      const result = await caller.getBooks({
        sortBy: "title",
        sortDirection: "asc",
      });

      expect(result.books).toEqual([withEffectivePrivacy(fakeBook1), withEffectivePrivacy(fakeBook2)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith({
        ...baseQuery,
        where: { userId: fakeBook1.userId },
        take: VALIDATION_LIMITS.BOOKS_QUERY_DEFAULT,
        orderBy: [{ titleSort: "asc" }, { id: "asc" }],
      });
    });

    it("sorts by title descending", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook1 = createFakeBook({ title: "Book 1" });
      const fakeBook2 = createFakeBook({ title: "Book 2" });

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook2, fakeBook1]);

      const result = await caller.getBooks({
        sortBy: "title",
        sortDirection: "desc",
      });

      expect(result.books).toEqual([withEffectivePrivacy(fakeBook2), withEffectivePrivacy(fakeBook1)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith({
        ...baseQuery,
        where: { userId: fakeBook1.userId },
        take: VALIDATION_LIMITS.BOOKS_QUERY_DEFAULT,
        orderBy: [{ titleSort: "desc" }, { id: "asc" }],
      });
    });

    it("sorts by createdAt ascending", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook1 = createFakeBook({ createdAt: subDays(new Date(), 1) });
      const fakeBook2 = createFakeBook({ createdAt: new Date() });

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook1, fakeBook2]);

      const result = await caller.getBooks({
        sortBy: "createdAt",
        sortDirection: "asc",
      });

      expect(result.books).toEqual([withEffectivePrivacy(fakeBook1), withEffectivePrivacy(fakeBook2)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith({
        ...baseQuery,
        where: { userId: fakeBook1.userId },
        take: VALIDATION_LIMITS.BOOKS_QUERY_DEFAULT,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
    });

    it("sorts by createdAt descending", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook1 = createFakeBook({ createdAt: subDays(new Date(), 1) });
      const fakeBook2 = createFakeBook({ createdAt: new Date() });

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook2, fakeBook1]);

      const result = await caller.getBooks({
        sortBy: "createdAt",
        sortDirection: "desc",
      });

      expect(result.books).toEqual([withEffectivePrivacy(fakeBook2), withEffectivePrivacy(fakeBook1)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith({
        ...baseQuery,
        where: { userId: fakeBook1.userId },
        take: VALIDATION_LIMITS.BOOKS_QUERY_DEFAULT,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      });
    });

    it("respects limit parameter", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook();

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook]);

      const limit = 1;
      const result = await caller.getBooks({ limit });

      expect(result.books).toEqual([withEffectivePrivacy(fakeBook)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith({
        ...baseQuery,
        where: { userId: fakeBook.userId },
        take: limit,
        orderBy: [{ titleSort: "asc" }, { id: "asc" }],
      });
    });

    it("applies filters together with sorting", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook1 = createFakeBook({ title: "Book 1" });
      const fakeBook2 = createFakeBook({ title: "Book 2" });

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook2, fakeBook1]);

      const result = await caller.getBooks({
        search: "book",
        sortBy: "title",
        sortDirection: "desc",
      });

      expect(result.books).toEqual([withEffectivePrivacy(fakeBook2), withEffectivePrivacy(fakeBook1)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith({
        ...baseQuery,
        where: {
          userId: fakeBook1.userId,
          OR: [
            { title: { contains: "book", mode: "insensitive" } },
            { author: { contains: "book", mode: "insensitive" } },
            { series: { name: { contains: "book", mode: "insensitive" } } },
            { isbn: { contains: "book", mode: "insensitive" } },
            genreMatch("book"),
          ],
        },
        orderBy: [{ titleSort: "desc" }, { id: "asc" }],
        take: VALIDATION_LIMITS.BOOKS_QUERY_DEFAULT,
      });
    });

    it("returns empty array when no matches found", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      const result = await caller.getBooks();

      expect(result.books).toEqual([]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith({
        where: { userId: mockUser.id },
        ...baseQuery,
      });
    });

    it("returns totalCount alongside books", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook();

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook]);
      vi.mocked(mockDb.book.count).mockResolvedValue(42);

      const result = await caller.getBooks();

      expect(result.totalCount).toEqual(42);
      expect(mockDb.book.count).toHaveBeenCalledWith({
        where: { userId: fakeBook.userId },
      });
    });

    it("calculates skip from page parameter", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook();

      vi.mocked(mockDb.book.findMany).mockResolvedValue([fakeBook]);
      vi.mocked(mockDb.book.count).mockResolvedValue(50);

      await caller.getBooks({ page: 3, limit: 10 });

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 20,
          take: 10,
        }),
      );
    });

    it("defaults to skip 0 when no page provided", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      await caller.getBooks();

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 0,
        }),
      );
    });

    it("sorts by series with multi-column orderBy", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      await caller.getBooks({ sortBy: "series" });

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ series: { nameSort: "asc" } }, { seriesIndex: "asc" }, { titleSort: "asc" }, { id: "asc" }],
        }),
      );
    });

    it("orders a later search page by the requested field, then by id as the tie-breaker", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      await caller.getBooks({ search: "fic", sortBy: "pageCount", sortDirection: "desc", page: 2 });

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ pageCount: { sort: "desc", nulls: "last" } }, { id: "asc" }],
        }),
      );
    });

    it("filters by rating with gte operator", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      await caller.getBooks({ rating: 4 });

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            rating: { gte: 4 },
          }),
        }),
      );
    });

    describe("Genre search", () => {
      // Prisma is mocked, so these tests pin the query the router sends rather than the rows it gets back.
      // Returning a book once when several of its Genres match is guaranteed by Prisma's `some` relation filter.

      it("includes a case-insensitive Genre name condition in the search", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

        await caller.getBooks({ search: "hORROR" });

        expect(mockDb.book.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({ OR: expect.arrayContaining([genreMatch("hORROR")]) }),
          }),
        );
      });

      it("counts the total with the same condition it fetches with", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

        await caller.getBooks({ search: "Horror" });

        const { where } = vi.mocked(mockDb.book.findMany).mock.calls[0][0] ?? {};
        expect(mockDb.book.count).toHaveBeenCalledWith({ where });
      });

      it("keeps the status filter alongside the Genre name condition", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

        await caller.getBooks({ search: "Horror", status: "READING" });

        expect(mockDb.book.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              status: "READING",
              OR: expect.arrayContaining([genreMatch("Horror")]),
            }),
          }),
        );
      });

      it("keeps the unrated filter alongside the Genre name condition", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

        await caller.getBooks({ search: "Horror", unrated: true });

        expect(mockDb.book.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              rating: null,
              OR: expect.arrayContaining([genreMatch("Horror")]),
            }),
          }),
        );
      });

      it("keeps the requested sort order when the search includes Genre names", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

        await caller.getBooks({ search: "Horror", sortBy: "createdAt", sortDirection: "desc" });

        expect(mockDb.book.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({ OR: expect.arrayContaining([genreMatch("Horror")]) }),
            orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          }),
        );
      });

      it("puts no privacy condition on the Genres it searches", async () => {
        const { mockDb, caller } = createMockCaller(bookRouter);
        vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

        await caller.getBooks({ search: "Erotica" });

        const { where } = vi.mocked(mockDb.book.findMany).mock.calls[0][0] ?? {};
        const genreCondition = where?.OR?.find((condition) => "genres" in condition);
        expect(genreCondition).toEqual(genreMatch("Erotica"));
      });
    });
  });

  describe("getSeriesList", () => {
    beforeEach(() => vi.clearAllMocks());

    it("returns series data with book counts", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const heresyBooks = [
        createFakeBook({ id: 1, seriesIndex: 1 }),
        createFakeBook({ id: 2, seriesIndex: 2 }),
        createFakeBook({ id: 3, seriesIndex: 3 }),
      ];
      const gauntBooks = [createFakeBook({ id: 4, seriesIndex: 1 }), createFakeBook({ id: 5, seriesIndex: 2 })];

      vi.mocked(mockDb.series.findMany).mockResolvedValue([
        {
          id: "s1",
          name: "Horus Heresy",
          nameSort: "horus heresy",
          userId: "test-user-123",
          books: heresyBooks,
          _count: { books: 3 },
        },
        {
          id: "s2",
          name: "Gaunt's Ghosts",
          nameSort: "gaunt's ghosts",
          userId: "test-user-123",
          books: gauntBooks,
          _count: { books: 2 },
        },
      ] as never);

      const result = await caller.getSeriesList();

      expect(result.seriesData).toHaveLength(2);
      expect(result.seriesData[0].name).toEqual("Horus Heresy");
      expect(result.seriesData[0].bookCount).toEqual(3);
      expect(result.seriesData[0].books).toEqual(heresyBooks);
      expect(result.seriesData[1].name).toEqual("Gaunt's Ghosts");
      expect(result.seriesData[1].bookCount).toEqual(2);
      expect(result.seriesData[1].books).toEqual(gauntBooks);
    });

    it("returns empty array when no series exist", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.series.findMany).mockResolvedValue([]);

      const result = await caller.getSeriesList();

      expect(result.seriesData).toEqual([]);
    });

    it("limits the books loaded per series", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.series.findMany).mockResolvedValue([]);

      await caller.getSeriesList();

      expect(mockDb.series.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({
            books: expect.objectContaining({ take: 5 }),
          }),
        }),
      );
    });

    it("only queries series for the current user", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(bookRouter);

      vi.mocked(mockDb.series.findMany).mockResolvedValue([]);

      await caller.getSeriesList();

      expect(mockDb.series.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: mockUser.id },
        }),
      );
    });
  });

  describe("getDashBoardBooks", () => {
    beforeEach(() => vi.clearAllMocks());

    it("returns reading books sorted by latest reading progress", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const progressDate = new Date();
      const readingBook = createFakeBook({
        status: "READING",
        updatedAt: new Date(),
      });
      const mockBook = { ...readingBook, readingProgresses: [{ createdAt: progressDate }] };

      vi.mocked(mockDb.book.findMany).mockResolvedValue([mockBook]);
      vi.mocked(mockDb.book.count).mockResolvedValue(1);

      const result = await caller.getDashBoardBooks();

      expect(result.readingBooks).toEqual([withEffectivePrivacy(readingBook)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: "READING" }),
          take: 10,
          include: expect.objectContaining({
            readingProgresses: expect.objectContaining({
              take: 1,
              orderBy: { createdAt: "desc" },
            }),
          }),
        }),
      );
    });

    it("sorts reading books by their latest logged progress, never by an Abandonment entry", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      await caller.getDashBoardBooks();

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: "READING" }),
          include: expect.objectContaining({
            readingProgresses: expect.objectContaining({ where: { kind: "PROGRESS" } }),
          }),
        }),
      );
    });

    it("returns readingBooksCount from the count query", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(25);

      const result = await caller.getDashBoardBooks();

      expect(result.readingBooksCount).toEqual(25);
      expect(mockDb.book.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: "READING" }),
        }),
      );
    });

    it("returns read next books ordered by updatedAt desc", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const readNextBook = createFakeBook({
        status: "READ_NEXT",
        updatedAt: new Date(),
      });

      vi.mocked(mockDb.book.findMany).mockResolvedValue([readNextBook]);
      vi.mocked(mockDb.book.count).mockResolvedValue(1);

      const result = await caller.getDashBoardBooks();

      expect(result.readNextBooks).toEqual([withEffectivePrivacy(readNextBook)]);
    });

    it("returns readNextBooksCount from the count query", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(15);

      const result = await caller.getDashBoardBooks();

      expect(result.readNextBooksCount).toEqual(15);
    });

    it("returns books finished within the recent window", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const recentBook = createFakeBook({
        status: "READ",
        finishedAt: subDays(new Date(), 3),
      });

      vi.mocked(mockDb.book.findMany).mockResolvedValue([recentBook]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      const result = await caller.getDashBoardBooks();

      expect(result.recentlyReadBooks).toEqual([withEffectivePrivacy(recentBook)]);
      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: "READ",
            finishedAt: { gte: expect.any(Date) },
          }),
          orderBy: { finishedAt: "desc" },
          take: 10,
        }),
      );
    });

    it("scopes all queries to current user", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      await caller.getDashBoardBooks();

      // All 5 calls (3 findMany + 2 count) should include userId
      const findManyCalls = vi.mocked(mockDb.book.findMany).mock.calls;
      const countCalls = vi.mocked(mockDb.book.count).mock.calls;

      findManyCalls.forEach((call) => {
        expect(call[0]).toEqual(
          expect.objectContaining({
            where: expect.objectContaining({ userId: mockUser.id }),
          }),
        );
      });
      countCalls.forEach((call) => {
        expect(call[0]).toEqual(
          expect.objectContaining({
            where: expect.objectContaining({ userId: mockUser.id }),
          }),
        );
      });
    });

    it("leaves Private Books out of all three lists by default", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      await caller.getDashBoardBooks();

      const listWheres = vi.mocked(mockDb.book.findMany).mock.calls.map((call) => call[0]?.where);
      expect(listWheres).toHaveLength(3);
      listWheres.forEach((where) =>
        expect(where).toEqual(expect.objectContaining({ AND: expect.arrayContaining([notPrivateBookWhere]) })),
      );
    });

    it("keeps Private Books in all three lists when includePrivate is set", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      await caller.getDashBoardBooks({ includePrivate: true });

      const listWheres = vi.mocked(mockDb.book.findMany).mock.calls.map((call) => call[0]?.where);
      expect(listWheres).toHaveLength(3);
      listWheres.forEach((where) =>
        expect(where).not.toEqual(expect.objectContaining({ AND: expect.arrayContaining([notPrivateBookWhere]) })),
      );
    });

    it("returns each listed book with its effective privacy", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const genrePrivateBook = createFakeBook({
        privacyMode: "AUTOMATIC",
        genres: [{ name: "Erotica", isPrivate: true }],
      });
      const mockBook = { ...genrePrivateBook, readingProgresses: [] };
      vi.mocked(mockDb.book.findMany).mockResolvedValue([mockBook]);
      vi.mocked(mockDb.book.count).mockResolvedValue(1);

      const result = await caller.getDashBoardBooks({ includePrivate: true });

      const expectedPrivacy = { isPrivate: true, privateGenre: "Erotica" };
      expect(result.readingBooks[0]?.privacy).toEqual(expectedPrivacy);
      expect(result.readNextBooks[0]?.privacy).toEqual(expectedPrivacy);
      expect(result.recentlyReadBooks[0]?.privacy).toEqual(expectedPrivacy);
    });

    it("leaves Private Books out of the Up Next count even when includePrivate is set", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      await caller.getDashBoardBooks({ includePrivate: true });

      expect(mockDb.book.count).toHaveBeenCalledWith({
        where: { status: "READ_NEXT", userId: expect.any(String), AND: [notPrivateBookWhere] },
      });
    });

    it("leaves Private Books out of the Currently Reading count even when includePrivate is set", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.book.count).mockResolvedValue(0);

      await caller.getDashBoardBooks({ includePrivate: true });

      expect(mockDb.book.count).toHaveBeenCalledWith({
        where: { status: "READING", userId: expect.any(String), AND: [notPrivateBookWhere] },
      });
    });
  });

  describe("deleteBook", () => {
    beforeEach(() => {
      mockDel.mockClear();
      vi.clearAllMocks();
    });

    it("deletes book successfully when user owns it", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook();

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.book.delete).mockResolvedValue(fakeBook);

      await caller.deleteBook(fakeBook.id);

      expect(mockDb.book.delete).toHaveBeenCalledWith({
        where: { id: fakeBook.id },
      });
    });

    it("deletes associated cover image from Vercel Blob when book has cover", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const coverUrl = "https://test.public.blob.vercel-storage.com/covers/123";
      const fakeBook = createFakeBook({ coverUrl });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      mockDel.mockResolvedValue(undefined);

      await caller.deleteBook(fakeBook.id);

      expect(mockDel).toHaveBeenCalledWith(coverUrl);
    });

    it("throws NOT_FOUND when book doesn't exist", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(null);

      await expect(caller.deleteBook(1)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("throws FORBIDDEN when user doesn't own book", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({ userId: "other-user" });
      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      await expect(caller.deleteBook(1)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(mockLogger.warn).toHaveBeenCalled();
    });
  });

  describe("updateBook", () => {
    beforeEach(() => vi.clearAllMocks());

    it("updates book fields successfully", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({
        title: "Original Title",
        summary: "Original Summary",
        pageCount: 100,
      });

      const updateData = {
        title: "Updated Title",
        summary: "Updated Summary",
        pageCount: 200,
      };
      const updatedBook = createFakeBook(updateData);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.book.update).mockResolvedValue(updatedBook);

      const result = await caller.updateBook({
        bookId: fakeBook.id,
        data: updateData,
      });

      expect(result.book.title).toEqual(updateData.title);
      expect(result.book.summary).toEqual(updateData.summary);
      expect(result.book.pageCount).toEqual(updateData.pageCount);
    });

    it("recalculates titleSort when title is updated", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({
        title: "The Original Title",
      });

      const newTitle = "The Updated Title";
      const newTitleSort = createTitleSort(newTitle);
      const updateData = {
        title: newTitle,
      };
      const updatedBook = createFakeBook(updateData);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.book.update).mockResolvedValue(updatedBook);

      await caller.updateBook({
        bookId: fakeBook.id,
        data: updateData,
      });

      expect(mockDb.book.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            title: newTitle,
            titleSort: newTitleSort,
          }),
        }),
      );
    });

    it("recalculates authorSort when author is updated", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({
        author: "Original Author",
      });

      const newAuthor = "Updated Author";
      const newAuthorSort = createAuthorSort(newAuthor);
      const updateData = {
        author: newAuthor,
      };
      const updatedBook = createFakeBook(updateData);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.book.update).mockResolvedValue(updatedBook);

      await caller.updateBook({
        bookId: fakeBook.id,
        data: updateData,
      });

      expect(mockDb.book.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            author: newAuthor,
            authorSort: newAuthorSort,
          }),
        }),
      );
    });

    it("detects duplicate series position via P2002 constraint", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({ id: 1, seriesId: "series-id-1", seriesIndex: 1 });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.book.update).mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError("Unique constraint", {
          code: "P2002",
          clientVersion: "5.0.0",
          batchRequestIdx: undefined,
          meta: undefined,
        }),
      );

      await expect(
        caller.updateBook({
          bookId: fakeBook.id,
          data: { seriesIndex: 2 },
        }),
      ).rejects.toMatchObject({
        code: "CONFLICT",
      });
    });

    it("detects duplicate ISBN (excluding self)", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({
        id: 1,
        isbn: "9781789993448",
      });

      const conflictingBook = createFakeBook({
        id: 2,
        isbn: "9780316769488",
        title: "Conflicting Book",
      });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.book.findFirst).mockResolvedValue(conflictingBook);

      await expect(
        caller.updateBook({
          bookId: fakeBook.id,
          data: { isbn: "9780316769488" },
        }),
      ).rejects.toMatchObject({
        code: "CONFLICT",
      });
    });

    it("deletes old cover from Vercel Blob when cover URL changes", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const oldCoverUrl = "https://test.public.blob.vercel-storage.com/covers/old";
      const fakeBook = createFakeBook({ coverUrl: oldCoverUrl });

      const newCoverUrl = "https://test.public.blob.vercel-storage.com/covers/new";
      const updatedBook = createFakeBook({ coverUrl: newCoverUrl });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);
      vi.mocked(mockDb.book.update).mockResolvedValue(updatedBook);
      mockDel.mockResolvedValue(undefined);

      await caller.updateBook({
        bookId: fakeBook.id,
        data: { coverUrl: newCoverUrl },
      });

      expect(mockDel).toHaveBeenCalledWith(oldCoverUrl);
    });

    it("throws NOT_FOUND when book doesn't exist", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(null);

      await expect(
        caller.updateBook({
          bookId: 999,
          data: { title: "New Title" },
        }),
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("throws FORBIDDEN when user doesn't own book", async () => {
      const { mockDb, caller, mockLogger } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({ userId: "other-user" });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      await expect(
        caller.updateBook({
          bookId: fakeBook.id,
          data: { title: "New Title" },
        }),
      ).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(mockLogger.warn).toHaveBeenCalled();
    });
  });

  describe("updateRating", () => {
    it("sets a rating successfully", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      const book = createFakeBook({ id: 1, userId: "test-user-123", rating: null });
      const updatedBook = createFakeBook({ ...book, rating: 4 });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(book);
      vi.mocked(mockDb.book.update).mockResolvedValue(updatedBook);

      const result = await caller.updateRating({ bookId: 1, rating: 4 });

      expect(mockDb.book.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { rating: 4 },
      });
      expect(result.book.rating).toBe(4);
    });

    it("clears a rating by setting null", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      const book = createFakeBook({ id: 1, userId: "test-user-123", rating: 4 });
      const updatedBook = createFakeBook({ ...book, rating: null });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(book);
      vi.mocked(mockDb.book.update).mockResolvedValue(updatedBook);

      const result = await caller.updateRating({ bookId: 1, rating: null });

      expect(mockDb.book.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { rating: null },
      });
      expect(result.book.rating).toBeNull();
    });

    it("throws FORBIDDEN when book belongs to another user", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      const book = createFakeBook({ id: 1, userId: "other-user-456" });
      vi.mocked(mockDb.book.findUnique).mockResolvedValue(book);

      await expect(caller.updateRating({ bookId: 1, rating: 3 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("throws NOT_FOUND when book does not exist", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(null);

      await expect(caller.updateRating({ bookId: 999, rating: 3 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("rejects a rating below the minimum", async () => {
      const { caller } = createMockCaller(bookRouter);

      await expect(caller.updateRating({ bookId: 1, rating: 0 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("rejects a rating above the maximum", async () => {
      const { caller } = createMockCaller(bookRouter);

      await expect(caller.updateRating({ bookId: 1, rating: 6 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
  });

  describe("setPrivacy", () => {
    beforeEach(() => vi.clearAllMocks());

    it("saves the requested privacy mode on the book", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(createFakeBook({ id: 1 }));
      vi.mocked(mockDb.book.update).mockResolvedValue(createFakeBook({ id: 1, privacyMode: "PRIVATE" }));

      await caller.setPrivacy({ bookId: 1, privacyMode: "PRIVATE" });

      expect(mockDb.book.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1 }, data: { privacyMode: "PRIVATE" } }),
      );
    });

    it("returns a book marked Private as private", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(createFakeBook({ id: 1 }));
      vi.mocked(mockDb.book.update).mockResolvedValue(createFakeBook({ id: 1, privacyMode: "PRIVATE" }));

      const result = await caller.setPrivacy({ bookId: 1, privacyMode: "PRIVATE" });

      expect(result.privacy).toEqual({ isPrivate: true, privateGenre: null });
    });

    it("returns the responsible Private Genre for an Automatic book made private by its Genres", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(createFakeBook({ id: 1, privacyMode: "PUBLIC" }));
      vi.mocked(mockDb.book.update).mockResolvedValue(
        createFakeBook({ id: 1, privacyMode: "AUTOMATIC", genres: [{ name: "Erotica", isPrivate: true }] }),
      );

      const result = await caller.setPrivacy({ bookId: 1, privacyMode: "AUTOMATIC" });

      expect(result.privacy).toEqual({ isPrivate: true, privateGenre: "Erotica" });
    });

    it("throws FORBIDDEN without changing a book that belongs to another user", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(createFakeBook({ id: 1, userId: "other-user-456" }));

      await expect(caller.setPrivacy({ bookId: 1, privacyMode: "PRIVATE" })).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
      expect(mockDb.book.update).not.toHaveBeenCalled();
    });

    it("throws NOT_FOUND when the book does not exist", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(null);

      await expect(caller.setPrivacy({ bookId: 999, privacyMode: "PRIVATE" })).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });

    it("rejects an unknown privacy mode", async () => {
      const { caller } = createMockCaller(bookRouter);

      await expect(
        caller.setPrivacy({ bookId: 1, privacyMode: "HIDDEN" as unknown as "PRIVATE" }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
  });

  describe("Edge Cases", () => {
    beforeEach(() => vi.clearAllMocks());

    it("handles books with special characters in title/author", async () => {
      const { caller, mockDb } = createMockCaller(bookRouter);

      const specialCharacterBook = {
        title: "The Hitchhiker's — Guide: Vol. 1",
        author: "J.R.R. Tolkien & C. Tolkien",
        publishedYear: 2026,
      };

      const createdBook = createFakeBook(specialCharacterBook);

      vi.mocked(mockDb.book.create).mockResolvedValue(createdBook);
      vi.mocked(mockDb.book.findFirst).mockResolvedValue(null);

      const result = await caller.createBook(specialCharacterBook);

      expect(result.book.title).toEqual(specialCharacterBook.title);
      expect(result.book.author).toEqual(specialCharacterBook.author);
      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          title: specialCharacterBook.title,
          author: specialCharacterBook.author,
        }),
      });
    });

    it("handles concurrent updates to same book (transaction safety)", async () => {
      const { mockDb, caller } = createMockCaller(bookRouter);

      const fakeBook = createFakeBook({ status: "READING", progress: 50 });
      const updatedBook = createFakeBook({ status: "READ", progress: 100 });

      vi.mocked(mockDb.book.findUnique).mockResolvedValue(fakeBook);

      let transactionCallCount = 0;
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => {
        transactionCallCount++;
        const fakeTxClient = {
          book: {
            update: vi.fn().mockResolvedValue(updatedBook),
          },
        } as unknown as typeof mockDb;
        return callback(fakeTxClient);
      });

      const [result1, result2] = await Promise.all([
        caller.updateReadingStatus({ bookId: fakeBook.id, newStatus: "READ" }),
        caller.updateReadingStatus({ bookId: fakeBook.id, newStatus: "READ" }),
      ]);

      expect(result1.updatedBook.status).toEqual("READ");
      expect(result2.updatedBook.status).toEqual("READ");
      expect(transactionCallCount).toBe(2);
    });
  });
});
