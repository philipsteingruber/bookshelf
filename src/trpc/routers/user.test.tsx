import { subDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type z from "zod";

import type { ReadStatus } from "@/generated/prisma/enums";
import type { bookCSVSchema } from "@/lib/schemas/import";
import {
  createFakeBook,
  createFakeReadingGoal,
  createFakeUser,
  createFakeUserStats,
  createMockCaller,
  createMockDb,
} from "@/lib/test-utils";
import type * as StatsUpdates from "@/lib/reading/stats-updates";
import { recalculateAllUserStats } from "@/lib/reading/stats-updates";
import { userRouter } from "@/trpc/routers/user";

// Pass through to the real implementation so existing tests keep exercising it,
// while letting tests assert that a procedure triggered a recalculation.
vi.mock("@/lib/reading/stats-updates", async (importOriginal) => {
  const actual = await importOriginal<typeof StatsUpdates>();
  return { ...actual, recalculateAllUserStats: vi.fn(actual.recalculateAllUserStats) };
});

const mockDate = new Date("2026-01-15T12:00:00Z");

describe("userRouter", () => {
  beforeEach(() => vi.clearAllMocks());
  describe("setReadingGoal", () => {
    it("upserts reading goal with correct userId and year", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeGoal = createFakeReadingGoal();
      vi.mocked(mockDb.readingGoal.upsert).mockResolvedValue(fakeGoal);

      await caller.setReadingGoal(1);

      expect(mockDb.readingGoal.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_year: {
              userId: mockUser.id,
              year: new Date().getFullYear(),
            },
          },
        }),
      );
    });

    it("rejects non-positive numbers", async () => {
      const { caller } = createMockCaller(userRouter);

      await expect(caller.setReadingGoal(-1)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    });

    it("rejects non-integer numbers", async () => {
      const { caller } = createMockCaller(userRouter);

      await expect(caller.setReadingGoal(0.5)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    });

    it("uses user local year, not UTC year, when setting reading goal", async () => {
      // 1 AM UTC Jan 1 2026 = Dec 31 2025 in UTC-5 (America/New_York)
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T01:00:00Z"));

      const mockUser = createFakeUser({ timezone: "America/New_York" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });

      const fakeGoal = createFakeReadingGoal({ year: 2025 });
      vi.mocked(mockDb.readingGoal.upsert).mockResolvedValue(fakeGoal);

      await caller.setReadingGoal(12);

      expect(mockDb.readingGoal.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_year: {
              userId: mockUser.id,
              year: 2025, // local year in EST, not 2026 (UTC year)
            },
          },
        }),
      );

      vi.useRealTimers();
    });
  });

  describe("getReadingGoal", () => {
    it("upserts reading goal with correct userId and year", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeGoal = createFakeReadingGoal();
      vi.mocked(mockDb.readingGoal.upsert).mockResolvedValue(fakeGoal);

      await caller.getReadingGoal();

      expect(mockDb.readingGoal.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_year: {
              userId: mockUser.id,
              year: new Date().getFullYear(),
            },
          },
        }),
      );
    });

    it("returns defaultReadingThreshold from user", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeGoal = createFakeReadingGoal();
      vi.mocked(mockDb.readingGoal.upsert).mockResolvedValue(fakeGoal);

      const result = await caller.getReadingGoal();

      expect(result.defaultReadingThreshold).toEqual(mockUser.defaultReadingThreshold);
    });
  });

  describe("getReadingGoalHistory", () => {
    it("queries goals with correct userId and orderBy", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      vi.mocked(mockDb.readingGoal.findMany).mockResolvedValue([]);

      await caller.getReadingGoalHistory();

      expect(mockDb.readingGoal.findMany).toHaveBeenCalledWith({
        where: { userId: mockUser.id },
        orderBy: { year: "desc" },
      });
    });
  });

  describe("setReadingGoalThreshold", () => {
    it("updates user's defaultReadingThreshold", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);

      const newThreshold = 10;
      await caller.setReadingGoalThreshold(newThreshold);

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { id: expect.any(String) },
        data: { defaultReadingThreshold: newThreshold },
      });
    });

    it("rejects negative numbers", async () => {
      const { caller } = createMockCaller(userRouter);

      await expect(caller.setReadingGoalThreshold(-1)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    });

    it("rejects non-integer numbers", async () => {
      const { caller } = createMockCaller(userRouter);

      await expect(caller.setReadingGoalThreshold(0.5)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    });

    it("accepts zero", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);

      const result = await caller.setReadingGoalThreshold(0);

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { id: expect.any(String) },
        data: { defaultReadingThreshold: 0 },
      });
      expect(result.newThreshold).toEqual(0);
    });
  });

  describe("getYearlyBookStats", () => {
    beforeEach(() => vi.clearAllMocks());

    it("returns booksFinishedByYear grouped by year", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);

      const books = [
        createFakeBook({ status: "READ", finishedAt: new Date("2025-06-15"), pageCount: 300 }),
        createFakeBook({ status: "READ", finishedAt: new Date("2025-09-01"), pageCount: 250 }),
        createFakeBook({ status: "READ", finishedAt: new Date("2024-03-10"), pageCount: 400 }),
      ];

      vi.mocked(mockDb.book.findMany).mockResolvedValue(books);

      const result = await caller.getYearlyBookStats();

      expect(result.booksFinishedByYear).toEqual([
        { year: 2025, count: 2 },
        { year: 2024, count: 1 },
      ]);
    });

    it("assigns a book to local year when finishedAt crosses UTC year boundary", async () => {
      // Book finished at 2025-01-01T03:00:00Z = Dec 31 2024 in America/New_York
      const mockUser = createFakeUser({ timezone: "America/New_York" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });

      const books = [createFakeBook({ status: "READ", finishedAt: new Date("2025-01-01T03:00:00Z"), pageCount: 300 })];

      vi.mocked(mockDb.book.findMany).mockResolvedValue(books);

      const result = await caller.getYearlyBookStats();

      expect(result.booksFinishedByYear).toEqual([{ year: 2024, count: 1 }]);
    });

    it("filters out books below page count threshold", async () => {
      const mockUser = createFakeUser({ defaultReadingThreshold: 200 });
      const { mockDb, caller } = createMockCaller(userRouter, {
        mockUser,
      });

      const books = [
        createFakeBook({ status: "READ", finishedAt: new Date("2025-06-15"), pageCount: 300 }),
        createFakeBook({ status: "READ", finishedAt: new Date("2025-09-01"), pageCount: 50 }),
      ];

      vi.mocked(mockDb.book.findMany).mockResolvedValue(books);

      const result = await caller.getYearlyBookStats();

      expect(result.booksFinishedByYear).toEqual([{ year: 2025, count: 1 }]);
    });

    it("leaves Private Books out of the books finished per year", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);

      const books = [
        createFakeBook({ status: "READ", finishedAt: new Date("2025-06-15"), pageCount: 300, privacyMode: "PUBLIC" }),
        createFakeBook({ status: "READ", finishedAt: new Date("2025-09-01"), pageCount: 300, privacyMode: "PRIVATE" }),
        createFakeBook({
          status: "READ",
          finishedAt: new Date("2024-03-10"),
          pageCount: 300,
          privacyMode: "AUTOMATIC",
          genres: [{ name: "Erotica", isPrivate: true }],
        }),
      ];

      vi.mocked(mockDb.book.findMany).mockResolvedValue(books);

      const result = await caller.getYearlyBookStats();

      expect(result.booksFinishedByYear).toEqual([{ year: 2025, count: 1 }]);
    });

    it("leaves Private Books out of the pages finished per year", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);

      const books = [
        createFakeBook({ status: "READ", finishedAt: new Date("2025-06-15"), pageCount: 300, privacyMode: "PUBLIC" }),
        createFakeBook({ status: "READ", finishedAt: new Date("2025-09-01"), pageCount: 250, privacyMode: "PRIVATE" }),
      ];

      vi.mocked(mockDb.book.findMany).mockResolvedValue(books);

      const result = await caller.getYearlyBookStats();

      expect(result.pagesFinishedByYear).toEqual([{ year: 2025, pages: 300 }]);
    });

    it("returns empty array when no finished books exist", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      const result = await caller.getYearlyBookStats();

      expect(result.booksFinishedByYear).toEqual([]);
    });

    it("uses user's defaultReadingThreshold", async () => {
      const customThreshold = 100;
      const mockUser = createFakeUser({
        defaultReadingThreshold: customThreshold,
      });
      const { mockDb, caller } = createMockCaller(userRouter, {
        mockUser,
      });

      const books = [
        createFakeBook({ status: "READ", finishedAt: new Date("2025-06-15"), pageCount: 150 }),
        createFakeBook({ status: "READ", finishedAt: new Date("2025-09-01"), pageCount: 50 }),
      ];

      vi.mocked(mockDb.book.findMany).mockResolvedValue(books);

      const result = await caller.getYearlyBookStats();

      // 150 >= 100 threshold, 50 < 100 threshold
      expect(result.booksFinishedByYear).toEqual([{ year: 2025, count: 1 }]);
    });

    it("only queries finished or previously-finished books for current user", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      await caller.getYearlyBookStats();

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: mockUser.id,
            finishedAt: { not: null },
          },
        }),
      );
    });
  });

  describe("getUserStats", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns UserStats for current user", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeStats = createFakeUserStats({
        userId: mockUser.id,
        currentStreak: 5,
        longestStreak: 10,
        lastReadingDate: mockDate,
        lastQualifyingReadingDate: mockDate,
        totalPagesRead: 1000,
        totalActiveDays: 30,
      });
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(fakeStats);

      const result = await caller.getUserStats();

      expect(result.currentStreak).toBe(5);
      expect(result.longestStreak).toBe(10);
      expect(result.totalPagesRead).toBe(1000);
      expect(result.totalActiveDays).toBe(30);
    });

    it("creates UserStats with defaults if it doesn't exist", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeStats = createFakeUserStats({ userId: mockUser.id });
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(fakeStats);

      await caller.getUserStats();

      expect(mockDb.userStats.upsert).toHaveBeenCalledWith({
        where: { userId: mockUser.id },
        create: { userId: mockUser.id },
        update: {},
      });
    });

    it("returns currentStreak as-is when lastQualifyingReadingDate is today", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeStats = createFakeUserStats({
        userId: mockUser.id,
        currentStreak: 7,
        lastQualifyingReadingDate: mockDate,
      });
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(fakeStats);

      const result = await caller.getUserStats();

      expect(result.currentStreak).toBe(7);
    });

    it("returns currentStreak as-is when lastQualifyingReadingDate is yesterday", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeStats = createFakeUserStats({
        userId: mockUser.id,
        currentStreak: 7,
        lastQualifyingReadingDate: subDays(mockDate, 1),
      });
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(fakeStats);

      const result = await caller.getUserStats();

      expect(result.currentStreak).toBe(7);
    });

    it("returns currentStreak as 0 when lastQualifyingReadingDate is older than yesterday", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeStats = createFakeUserStats({
        userId: mockUser.id,
        currentStreak: 7,
        lastQualifyingReadingDate: subDays(mockDate, 2),
      });
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(fakeStats);

      const result = await caller.getUserStats();

      expect(result.currentStreak).toBe(0);
    });

    it("returns isActiveToday true only when lastReadingDate is today", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeStats = createFakeUserStats({
        userId: mockUser.id,
        lastReadingDate: mockDate,
        lastQualifyingReadingDate: mockDate,
      });
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(fakeStats);

      const result = await caller.getUserStats();

      expect(result.isActiveToday).toBe(true);
    });

    it("returns isActiveToday false when lastReadingDate is yesterday", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeStats = createFakeUserStats({
        userId: mockUser.id,
        lastReadingDate: subDays(mockDate, 1),
        lastQualifyingReadingDate: subDays(mockDate, 1),
      });
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(fakeStats);

      const result = await caller.getUserStats();

      expect(result.isActiveToday).toBe(false);
    });

    it("returns correct longestStreak regardless of current streak validity", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const fakeStats = createFakeUserStats({
        userId: mockUser.id,
        currentStreak: 5,
        longestStreak: 20,
        lastQualifyingReadingDate: subDays(mockDate, 5), // Streak is broken
      });
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(fakeStats);

      const result = await caller.getUserStats();

      expect(result.currentStreak).toBe(0); // Streak is broken
      expect(result.longestStreak).toBe(20); // longestStreak preserved
    });

    it("returns streakThreshold from user", async () => {
      const mockUser = createFakeUser({ minimumPagesForStreak: 25 });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });

      const fakeStats = createFakeUserStats({ userId: mockUser.id });
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(fakeStats);

      const result = await caller.getUserStats();

      expect(result.streakThreshold).toBe(25);
    });
  });

  describe("setStreakThreshold", () => {
    it("updates user's minimumPagesForStreak", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.userStats.update).mockResolvedValue(createFakeUserStats({ userId: mockUser.id }));

      await caller.setStreakThreshold(50);

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { minimumPagesForStreak: 50 },
      });
    });

    it("rejects negative values", async () => {
      const { caller } = createMockCaller(userRouter);

      await expect(caller.setStreakThreshold(-1)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    });

    it("rejects values over the maximum streak threshold", async () => {
      const { caller } = createMockCaller(userRouter);

      await expect(caller.setStreakThreshold(1001)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    });

    it("accepts 0", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.userStats.update).mockResolvedValue(createFakeUserStats({ userId: mockUser.id }));

      const result = await caller.setStreakThreshold(0);

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { minimumPagesForStreak: 0 },
      });
      expect(result.success).toBe(true);
    });

    it("triggers streak recalculation after update", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(createFakeUserStats({ userId: mockUser.id }));

      await caller.setStreakThreshold(30);

      // recalculateAllUserStats queries readingProgress and upserts userStats
      expect(mockDb.readingProgress.findMany).toHaveBeenCalled();
      expect(mockDb.userStats.upsert).toHaveBeenCalled();
    });

    it("returns success on valid input", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.userStats.update).mockResolvedValue(createFakeUserStats({ userId: mockUser.id }));

      const result = await caller.setStreakThreshold(100);

      expect(result).toEqual({ success: true });
    });
  });

  describe("setTimezone", () => {
    it("updates user's timezone when it has changed", async () => {
      const mockUser = createFakeUser({ timezone: "UTC" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.userStats.update).mockResolvedValue(createFakeUserStats({ userId: mockUser.id }));

      await caller.setTimezone("America/New_York");

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { timezone: "America/New_York" },
      });
    });

    it("does not update user's timezone when it hasn't changed", async () => {
      const mockUser = createFakeUser({ timezone: "America/New_York" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });

      await caller.setTimezone("America/New_York");

      expect(mockDb.user.update).not.toHaveBeenCalled();
    });

    it("triggers streak recalculation when timezone changes", async () => {
      const mockUser = createFakeUser({ timezone: "UTC" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.userStats.upsert).mockResolvedValue(createFakeUserStats({ userId: mockUser.id }));

      await caller.setTimezone("Europe/Paris");

      expect(mockDb.readingProgress.findMany).toHaveBeenCalled();
      expect(mockDb.userStats.upsert).toHaveBeenCalled();
    });

    it("rejects empty strings", async () => {
      const { caller } = createMockCaller(userRouter);

      await expect(caller.setTimezone("")).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    });

    it("returns success on valid input", async () => {
      const mockUser = createFakeUser({ timezone: "UTC" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });

      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.userStats.update).mockResolvedValue(createFakeUserStats({ userId: mockUser.id }));

      const result = await caller.setTimezone("Asia/Tokyo");

      expect(result).toEqual({ success: true });
    });
  });

  describe("getTimezone", () => {
    it("returns user's timezone", async () => {
      const mockUser = createFakeUser({ timezone: "America/Los_Angeles" });
      const { caller } = createMockCaller(userRouter, { mockUser });

      const result = await caller.getTimezone();

      expect(result.timezone).toBe("America/Los_Angeles");
    });
  });

  describe("getGenres", () => {
    it("lists only the user's Genres with their private flag, by name", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);
      const genres = [
        { id: "g1", name: "Erotica", isPrivate: true, userId: mockUser.id },
        { id: "g2", name: "Fantasy", isPrivate: false, userId: mockUser.id },
      ];
      vi.mocked(mockDb.genre.findMany).mockResolvedValue(genres);

      const result = await caller.getGenres();

      expect(mockDb.genre.findMany).toHaveBeenCalledWith({
        where: { userId: mockUser.id },
        select: { id: true, name: true, isPrivate: true },
        orderBy: { name: "asc" },
      });
      expect(result).toEqual({ genres });
    });
  });

  describe("setPrivateGenres", () => {
    type MockDb = ReturnType<typeof createMockCaller>["mockDb"];

    // setPrivateGenres recalculates stats; give each mock DB an empty reading
    // history to recalculate from, and run its transaction on the same client.
    const createSetPrivateGenresCaller = (): ReturnType<typeof createMockCaller<typeof userRouter>> => {
      const mockCaller = createMockCaller(userRouter);
      vi.mocked(mockCaller.mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockCaller.mockDb.$transaction).mockImplementation(async (callback) => callback(mockCaller.mockDb));
      return mockCaller;
    };

    // A transaction client separate from ctx.db, so a test can tell a write made
    // inside the transaction from one made outside it. A callback that throws
    // rejects the transaction, which Prisma rolls back.
    const createTransactionClient = (mockDb: MockDb): MockDb => {
      const tx = createMockDb();
      vi.mocked(tx.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => callback(tx));
      return tx;
    };

    it("marks the chosen Genres private, matching only the user's own Genres", async () => {
      const { mockDb, caller, mockUser } = createSetPrivateGenresCaller();

      await caller.setPrivateGenres({ genreIds: ["g1", "g2"] });

      expect(mockDb.genre.updateMany).toHaveBeenCalledWith({
        where: { userId: mockUser.id, id: { in: ["g1", "g2"] } },
        data: { isPrivate: true },
      });
    });

    it("clears the private flag on the user's Genres that were not chosen", async () => {
      const { mockDb, caller, mockUser } = createSetPrivateGenresCaller();

      await caller.setPrivateGenres({ genreIds: ["g1"] });

      expect(mockDb.genre.updateMany).toHaveBeenCalledWith({
        where: { userId: mockUser.id, id: { notIn: ["g1"] } },
        data: { isPrivate: false },
      });
    });

    it("recalculates the user's stats after saving", async () => {
      const { mockDb, caller, mockUser } = createSetPrivateGenresCaller();

      await caller.setPrivateGenres({ genreIds: ["g1"] });

      expect(recalculateAllUserStats).toHaveBeenCalledWith(mockDb, mockUser);
    });

    it("recalculates stats inside the transaction that saves the Private Genres", async () => {
      const { mockDb, caller, mockUser } = createSetPrivateGenresCaller();
      const tx = createTransactionClient(mockDb);

      await caller.setPrivateGenres({ genreIds: ["g1"] });

      expect(recalculateAllUserStats).toHaveBeenCalledWith(tx, mockUser);
    });

    it("leaves the Private Genres uncommitted when recalculating stats fails", async () => {
      const { mockDb, caller } = createSetPrivateGenresCaller();
      const tx = createTransactionClient(mockDb);
      vi.mocked(tx.userStats.upsert).mockRejectedValue(new Error("stats write failed"));

      await expect(caller.setPrivateGenres({ genreIds: ["g1"] })).rejects.toThrow();
      expect(mockDb.genre.updateMany).not.toHaveBeenCalled();
    });
  });

  describe("getExportData", () => {
    it("exports each book's Genre names", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      const genres = [
        { name: "Fantasy", isPrivate: false },
        { name: "Romance", isPrivate: true },
      ];
      vi.mocked(mockDb.book.findMany).mockResolvedValue([createFakeBook({ genres })]);
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingGoal.findMany).mockResolvedValue([]);

      const exported = await caller.getExportData();

      expect(exported.books[0]?.genres).toEqual(["Fantasy", "Romance"]);
    });

    it("exports the user's Genres with their private flags", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingGoal.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.genre.findMany).mockResolvedValue([
        { name: "Fantasy", isPrivate: false },
        { name: "Romance", isPrivate: true },
      ] as never);

      const exported = await caller.getExportData();

      expect(exported.genres).toEqual([
        { name: "Fantasy", isPrivate: false },
        { name: "Romance", isPrivate: true },
      ]);
    });
  });

  describe("importData", () => {
    const finishedAt = new Date("2025-09-12T19:00:00Z");
    const dnfAt = new Date("2025-10-03T08:00:00Z");
    const resetAt = new Date("2025-07-15T12:00:00Z");

    function csvBookRow(status: ReadStatus): z.input<typeof bookCSVSchema> {
      return {
        id: "1",
        title: "The Left Hand of Darkness",
        author: "Ursula K. Le Guin",
        review: "",
        summary: "",
        pageCount: "304",
        progress: "40",
        status,
        rating: "",
        goodreadsRating: "",
        seriesIndex: "",
        publishedYear: "",
        goodreadsUrl: null,
        googleBooksUrl: null,
        coverUrl: null,
        series: "",
        isbn: "",
        calibreId: "317",
        startedAt: "2025-08-01T10:00:00.000Z",
        finishedAt: finishedAt.toISOString(),
        dnfAt: dnfAt.toISOString(),
        resetAt: resetAt.toISOString(),
        createdAt: "2025-08-01T10:00:00.000Z",
        updatedAt: "2025-09-12T19:00:00.000Z",
      };
    }

    type MockDb = ReturnType<typeof createMockCaller>["mockDb"];

    function mockImportTransaction(mockDb: MockDb): void {
      vi.mocked(mockDb.book.create).mockResolvedValue(createFakeBook());
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingGoal.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.userStats.findUnique).mockResolvedValue(null);
      vi.mocked(mockDb.$transaction).mockImplementation(async (callback) => callback(mockDb));
    }

    it("drops finishedAt from a non-READ book imported from CSV", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } });

      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "READING", finishedAt: null }),
      });
    });

    it("keeps finishedAt on a READ book imported from CSV", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({ format: "csv", data: { books: [csvBookRow("READ")] } });

      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "READ", finishedAt }),
      });
    });

    async function importExportedBook(book: ReturnType<typeof createFakeBook>): Promise<MockDb> {
      const mockUser = createFakeUser({ id: "cluser000000001", name: "Test User" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });
      mockImportTransaction(mockDb);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([{ ...book, userId: mockUser.id }]);

      const exported = JSON.parse(JSON.stringify(await caller.getExportData()));
      await caller.importData({ format: "json", data: { json: exported } });
      return mockDb;
    }

    it("drops finishedAt from a non-READ book imported from JSON", async () => {
      const mockDb = await importExportedBook(createFakeBook({ status: "DNF", finishedAt }));

      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "DNF", finishedAt: null }),
      });
    });

    it("keeps dnfAt on a DNF book imported from CSV", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({ format: "csv", data: { books: [csvBookRow("DNF")] } });

      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "DNF", dnfAt }),
      });
    });

    it("drops dnfAt from a non-DNF book imported from CSV", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } });

      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "READING", dnfAt: null }),
      });
    });

    it("imports a CSV book from an export that predates the dnfAt column", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);
      const { dnfAt: _dnfAt, ...rowWithoutDnfAt } = csvBookRow("DNF");

      await caller.importData({ format: "csv", data: { books: [rowWithoutDnfAt] } });

      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "DNF", dnfAt: null }),
      });
    });

    it("keeps dnfAt on a DNF book imported from JSON", async () => {
      const mockDb = await importExportedBook(createFakeBook({ status: "DNF", dnfAt }));

      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "DNF", dnfAt }),
      });
    });

    it("drops dnfAt from a non-DNF book imported from JSON", async () => {
      const mockDb = await importExportedBook(createFakeBook({ status: "READ", finishedAt, dnfAt }));

      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "READ", dnfAt: null }),
      });
    });

    it("keeps a CSV book's calibreId", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } });

      expect(mockDb.book.create).toHaveBeenCalledWith({ data: expect.objectContaining({ calibreId: 317 }) });
    });

    it("keeps a CSV book's resetAt", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } });

      expect(mockDb.book.create).toHaveBeenCalledWith({ data: expect.objectContaining({ resetAt }) });
    });

    it("imports a null calibreId from a CSV export that predates the column", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);
      const { calibreId: _calibreId, ...rowWithoutCalibreId } = csvBookRow("READING");

      await caller.importData({ format: "csv", data: { books: [rowWithoutCalibreId] } });

      expect(mockDb.book.create).toHaveBeenCalledWith({ data: expect.objectContaining({ calibreId: null }) });
    });

    it("imports a null resetAt from a CSV export that predates the column", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);
      const { resetAt: _resetAt, ...rowWithoutResetAt } = csvBookRow("READING");

      await caller.importData({ format: "csv", data: { books: [rowWithoutResetAt] } });

      expect(mockDb.book.create).toHaveBeenCalledWith({ data: expect.objectContaining({ resetAt: null }) });
    });

    it("skips a CSV book whose calibreId already belongs to one of the user's books", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);
      vi.mocked(mockDb.book.findUnique).mockImplementation((async (args: { where: object }) =>
        "calibreId_userId" in args.where ? createFakeBook({ calibreId: 317 }) : null) as never);

      const result = await caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } });

      expect(result.skipped.books).toBe(1);
    });

    it("keeps a JSON book's calibreId", async () => {
      const mockDb = await importExportedBook(createFakeBook({ calibreId: 317 }));

      expect(mockDb.book.create).toHaveBeenCalledWith({ data: expect.objectContaining({ calibreId: 317 }) });
    });

    it("keeps a JSON book's resetAt", async () => {
      const mockDb = await importExportedBook(createFakeBook({ resetAt }));

      expect(mockDb.book.create).toHaveBeenCalledWith({ data: expect.objectContaining({ resetAt }) });
    });

    it("imports a null calibreId from a JSON export that predates the field", async () => {
      // createFakeBook has no calibreId or resetAt, like an export made before they existed.
      const mockDb = await importExportedBook(createFakeBook());

      expect(mockDb.book.create).toHaveBeenCalledWith({ data: expect.objectContaining({ calibreId: null }) });
    });

    it("imports a null resetAt from a JSON export that predates the field", async () => {
      const mockDb = await importExportedBook(createFakeBook());

      expect(mockDb.book.create).toHaveBeenCalledWith({ data: expect.objectContaining({ resetAt: null }) });
    });

    it("restores a JSON book's privacy mode", async () => {
      const mockDb = await importExportedBook(createFakeBook({ privacyMode: "PUBLIC" }));

      expect(mockDb.book.create).toHaveBeenCalledWith({ data: expect.objectContaining({ privacyMode: "PUBLIC" }) });
    });

    // An export made before Private Books: no privacy mode or Genres anywhere.
    async function importPrePrivacyExport(): Promise<MockDb> {
      const mockUser = createFakeUser({ id: "cluser000000001", name: "Test User" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });
      mockImportTransaction(mockDb);
      const book = createFakeBook({ userId: mockUser.id, privacyMode: "PRIVATE" });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([book]);

      const { genres: _genres, ...exported } = JSON.parse(JSON.stringify(await caller.getExportData()));
      exported.books = exported.books.map(
        ({ privacyMode: _privacyMode, genres: _bookGenres, ...rest }: Record<string, unknown>) => rest,
      );
      await caller.importData({ format: "json", data: { json: exported } });
      return mockDb;
    }

    it("imports a JSON book from an export that predates privacy as Automatic", async () => {
      const mockDb = await importPrePrivacyExport();

      expect(mockDb.book.create).toHaveBeenCalledWith({ data: expect.objectContaining({ privacyMode: "AUTOMATIC" }) });
    });

    it("imports an export that predates privacy without creating any Genres", async () => {
      const mockDb = await importPrePrivacyExport();

      expect(mockDb.genre.upsert).not.toHaveBeenCalled();
    });

    it("recalculates the user's stats after a JSON import", async () => {
      const mockDb = await importExportedBook(createFakeBook({ genres: [{ name: "Fantasy", isPrivate: true }] }));

      expect(mockDb.userStats.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: "cluser000000001" } }),
      );
    });

    it("links a JSON book to its exported Genres", async () => {
      const genres = [{ name: "Fantasy", isPrivate: false }];
      // mockImportTransaction creates every book as id 1.
      const mockDb = await importExportedBook(createFakeBook({ genres }));

      expect(mockDb.book.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { genres: { set: [{ id: "mock-genre-id" }] } },
      });
    });

    it("restores the user's Genres with their private flags from JSON", async () => {
      const mockUser = createFakeUser({ id: "cluser000000001", name: "Test User" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });
      mockImportTransaction(mockDb);
      vi.mocked(mockDb.genre.findMany).mockResolvedValue([{ name: "Romance", isPrivate: true }] as never);

      const exported = JSON.parse(JSON.stringify(await caller.getExportData()));
      await caller.importData({ format: "json", data: { json: exported } });

      expect(mockDb.genre.upsert).toHaveBeenCalledWith({
        where: { userId_name: { userId: mockUser.id, name: "Romance" } },
        create: { userId: mockUser.id, name: "Romance", isPrivate: true },
        update: { isPrivate: true },
      });
    });

    it("looks up an existing book for a CSV progress row by the row's author", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);
      vi.mocked(mockDb.book.findFirst).mockResolvedValue(null);

      await caller.importData({
        format: "csv",
        data: {
          progress: [
            {
              id: "cjld2cjxh0000qzrmn831i7rn",
              bookId: "1",
              bookTitle: "The Left Hand of Darkness",
              bookAuthor: "Ursula K. Le Guin",
              progress: "40",
              comments: "",
              createdAt: "2025-08-01T10:00:00.000Z",
            },
          ],
        },
      });

      expect(mockDb.book.findFirst).toHaveBeenCalledWith({
        where: expect.objectContaining({ title: "The Left Hand of Darkness", author: "Ursula K. Le Guin" }),
      });
    });
  });
});
