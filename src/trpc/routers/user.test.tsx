import { subDays } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type z from "zod";

import type { ReadStatus } from "@/generated/prisma/enums";
import type { ReadingCalendarProgress } from "@/lib/reading";
import { calculateWeeklyStats } from "@/lib/reading";
import type { bookCSVSchema, progressCSVSchema } from "@/lib/schemas/import";
import type { PagesReadByYear } from "@/lib/types";
import {
  createFakeBook,
  createFakeReadingGoal,
  createFakeReadingProgress,
  createFakeUser,
  createMockCaller,
} from "@/lib/test-utils";
import { buildPagesReadStats } from "@/lib/year-in-review/pages-read";
import { userRouter } from "@/trpc/routers/user";

const mockDate = new Date("2026-01-15T12:00:00Z");

type FakeBookOverrides = Parameters<typeof createFakeBook>[0];
/** A book as the Pages Read queries load it: with its progress entries alongside. */
type FakeBookWithProgress = ReturnType<typeof createFakeBook> & { readingProgresses: ReadingCalendarProgress[] };

/** A 100-page book (one page per percentage point) with its progress entries loaded alongside it. */
const bookWithProgress = (
  id: number,
  entries: { createdAt: string; progress: number }[],
  overrides: FakeBookOverrides = {},
): FakeBookWithProgress => ({
  ...createFakeBook({ id, title: `Book ${id}`, pageCount: 100, ...overrides }),
  readingProgresses: entries.map(({ createdAt, progress }) => ({
    bookId: id,
    progress,
    kind: "PROGRESS",
    createdAt: new Date(createdAt),
  })),
});

/** A book loaded with no progress entries. */
const withoutProgress = (overrides: FakeBookOverrides = {}): FakeBookWithProgress => ({
  ...createFakeBook(overrides),
  readingProgresses: [],
});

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
      const mockUser = createFakeUser({ defaultReadingThreshold: 137 });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });

      const fakeGoal = createFakeReadingGoal();
      vi.mocked(mockDb.readingGoal.upsert).mockResolvedValue(fakeGoal);

      const result = await caller.getReadingGoal();

      expect(result.defaultReadingThreshold).toBe(137);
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
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const newThreshold = 10;
      await caller.setReadingGoalThreshold(newThreshold);

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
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
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      const result = await caller.setReadingGoalThreshold(0);

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { defaultReadingThreshold: 0 },
      });
      expect(result.newThreshold).toEqual(0);
    });
  });

  describe("getYearlyBookStats", () => {
    beforeEach(() => vi.clearAllMocks());

    describe("Pages Read", () => {
      const now = new Date("2026-03-10T12:00:00Z");
      const utcReader = createFakeUser({ timezone: "UTC" });

      beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(now);
      });
      afterEach(() => {
        vi.useRealTimers();
      });

      const pagesReadIn = (result: { pagesReadByYear: PagesReadByYear[] }, year: number): number =>
        result.pagesReadByYear.find((entry) => entry.year === year)?.pages ?? 0;

      it("counts pages logged this year in a book still being read", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([
          bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 40 }], { status: "READING" }),
        ]);

        const result = await caller.getYearlyBookStats();

        expect(pagesReadIn(result, 2026)).toBe(40);
      });

      it("counts pages logged this year in an Abandoned Book", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([
          bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 25 }], { status: "DNF" }),
        ]);

        const result = await caller.getYearlyBookStats();

        expect(pagesReadIn(result, 2026)).toBe(25);
      });

      it("counts only this year's pages of a book finished this year but mostly read last year", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([
          bookWithProgress(1, [{ createdAt: "2025-12-20T12:00:00Z", progress: 90 }], {
            status: "READ",
            finishedAt: new Date("2026-01-05T12:00:00Z"),
          }),
        ]);

        const result = await caller.getYearlyBookStats();

        expect(pagesReadIn(result, 2026)).toBe(10);
      });

      it("counts pages of a book below the Reading Threshold", async () => {
        const reader = createFakeUser({ timezone: "UTC", defaultReadingThreshold: 200 });
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: reader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([
          bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 50 }], {
            status: "READ",
            finishedAt: new Date("2026-02-02T12:00:00Z"),
          }),
        ]);

        const result = await caller.getYearlyBookStats();

        expect(pagesReadIn(result, 2026)).toBe(100);
      });

      it("leaves books marked private out of Pages Read", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([
          bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 20 }]),
          bookWithProgress(2, [{ createdAt: "2026-02-01T12:00:00Z", progress: 50 }], { privacyMode: "PRIVATE" }),
        ]);

        const result = await caller.getYearlyBookStats();

        expect(pagesReadIn(result, 2026)).toBe(20);
      });

      it("leaves books private through a Private Genre out of Pages Read", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([
          bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 20 }]),
          bookWithProgress(2, [{ createdAt: "2026-02-01T12:00:00Z", progress: 50 }], {
            genres: [{ name: "Erotica", isPrivate: true }],
          }),
        ]);

        const result = await caller.getYearlyBookStats();

        expect(pagesReadIn(result, 2026)).toBe(20);
      });

      it("leaves books marked private out of Pages Read when includePrivate is false", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([
          bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 20 }]),
          bookWithProgress(2, [{ createdAt: "2026-02-01T12:00:00Z", progress: 50 }], { privacyMode: "PRIVATE" }),
        ]);

        const result = await caller.getYearlyBookStats({ includePrivate: false });

        expect(pagesReadIn(result, 2026)).toBe(20);
      });

      it("counts books marked private in Pages Read when includePrivate is true", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([
          bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 20 }]),
          bookWithProgress(2, [{ createdAt: "2026-02-01T12:00:00Z", progress: 50 }], { privacyMode: "PRIVATE" }),
        ]);

        const result = await caller.getYearlyBookStats({ includePrivate: true });

        expect(pagesReadIn(result, 2026)).toBe(70);
      });

      it("counts books private through a Private Genre in Pages Read when includePrivate is true", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([
          bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 20 }]),
          bookWithProgress(2, [{ createdAt: "2026-02-01T12:00:00Z", progress: 50 }], {
            genres: [{ name: "Erotica", isPrivate: true }],
          }),
        ]);

        const result = await caller.getYearlyBookStats({ includePrivate: true });

        expect(pagesReadIn(result, 2026)).toBe(70);
      });

      it("reports the current year's Pages Read equal to its Reading Calendar total", async () => {
        const books = [
          bookWithProgress(1, [
            { createdAt: "2025-11-20T12:00:00Z", progress: 30 },
            { createdAt: "2026-01-10T12:00:00Z", progress: 55 },
            { createdAt: "2026-02-14T12:00:00Z", progress: 70 },
          ]),
          bookWithProgress(2, [{ createdAt: "2026-03-01T12:00:00Z", progress: 15 }], {
            status: "READ",
            finishedAt: new Date("2026-03-02T12:00:00Z"),
          }),
        ];
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue(books);

        const calendar = await caller.getReadingCalendar();
        const result = await caller.getYearlyBookStats();

        const calendarTotal = calendar.days.reduce((sum, day) => sum + day.pages, 0);
        expect(pagesReadIn(result, 2026)).toBe(calendarTotal);
      });

      it("reports Pages Read for an earlier year with reading in it", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([
          bookWithProgress(1, [
            { createdAt: "2024-06-01T12:00:00Z", progress: 30 },
            { createdAt: "2025-06-01T12:00:00Z", progress: 80 },
          ]),
        ]);

        const result = await caller.getYearlyBookStats();

        expect(pagesReadIn(result, 2024)).toBe(30);
      });

      it("reports an earlier year's Pages Read equal to its Year in Review Pages Read total", async () => {
        const books = [
          bookWithProgress(1, [
            { createdAt: "2024-12-20T12:00:00Z", progress: 20 },
            { createdAt: "2025-03-10T12:00:00Z", progress: 65 },
          ]),
          bookWithProgress(2, [{ createdAt: "2025-07-01T12:00:00Z", progress: 40 }], {
            status: "READ",
            finishedAt: new Date("2025-08-01T12:00:00Z"),
          }),
          bookWithProgress(3, [{ createdAt: "2025-09-01T12:00:00Z", progress: 30 }], { status: "DNF" }),
        ];
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue(books);

        const result = await caller.getYearlyBookStats();

        const yearInReview = buildPagesReadStats({
          year: 2025,
          books,
          progress: books.flatMap((book) => book.readingProgresses),
          settings: { timezone: "UTC" },
        });
        expect(pagesReadIn(result, 2025)).toBe(yearInReview.pagesRead.total);
      });

      it("reports the current year even before any reading in it", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

        const result = await caller.getYearlyBookStats();

        expect(result.pagesReadByYear).toEqual([{ year: 2026, pages: 0 }]);
      });
    });

    describe("current year", () => {
      afterEach(() => {
        vi.useRealTimers();
      });

      it("reports the reader's new year when UTC is still in the old one", async () => {
        vi.useFakeTimers();
        // 06:00 Jan 1 2027 in Pacific/Auckland (UTC+13) while UTC is still on Dec 31 2026
        vi.setSystemTime(new Date("2026-12-31T17:00:00Z"));
        const reader = createFakeUser({ timezone: "Pacific/Auckland" });
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: reader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

        const result = await caller.getYearlyBookStats();

        expect(result.yearPosition).toEqual({ year: 2027, dayOfYear: 1, daysInYear: 365 });
      });
    });

    it("returns booksFinishedByYear grouped by year", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);

      const books = [
        withoutProgress({ status: "READ", finishedAt: new Date("2025-06-15"), pageCount: 300 }),
        withoutProgress({ status: "READ", finishedAt: new Date("2025-09-01"), pageCount: 250 }),
        withoutProgress({ status: "READ", finishedAt: new Date("2024-03-10"), pageCount: 400 }),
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

      const books = [withoutProgress({ status: "READ", finishedAt: new Date("2025-01-01T03:00:00Z"), pageCount: 300 })];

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
        withoutProgress({ status: "READ", finishedAt: new Date("2025-06-15"), pageCount: 300 }),
        withoutProgress({ status: "READ", finishedAt: new Date("2025-09-01"), pageCount: 50 }),
      ];

      vi.mocked(mockDb.book.findMany).mockResolvedValue(books);

      const result = await caller.getYearlyBookStats();

      expect(result.booksFinishedByYear).toEqual([{ year: 2025, count: 1 }]);
    });

    it("leaves Private Books out of the books finished per year", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);

      const books = [
        withoutProgress({ status: "READ", finishedAt: new Date("2025-06-15"), pageCount: 300, privacyMode: "PUBLIC" }),
        withoutProgress({ status: "READ", finishedAt: new Date("2025-09-01"), pageCount: 300, privacyMode: "PRIVATE" }),
        withoutProgress({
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

    it("counts Private Books in the books finished per year when includePrivate is true", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        withoutProgress({ status: "READ", finishedAt: new Date("2025-06-15"), pageCount: 300, privacyMode: "PUBLIC" }),
        withoutProgress({ status: "READ", finishedAt: new Date("2025-09-01"), pageCount: 300, privacyMode: "PRIVATE" }),
        withoutProgress({
          status: "READ",
          finishedAt: new Date("2025-03-10"),
          pageCount: 300,
          privacyMode: "AUTOMATIC",
          genres: [{ name: "Erotica", isPrivate: true }],
        }),
      ]);

      const result = await caller.getYearlyBookStats({ includePrivate: true });

      expect(result.booksFinishedByYear).toEqual([{ year: 2025, count: 3 }]);
    });

    it("returns empty array when no finished books exist", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      const result = await caller.getYearlyBookStats();

      expect(result.booksFinishedByYear).toEqual([]);
    });

    it("only queries the current user's books", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      await caller.getYearlyBookStats();

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: mockUser.id }) }),
      );
    });
  });

  describe("getUserStats", () => {
    const daysAgo = (days: number): string => subDays(mockDate, days).toISOString();

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(mockDate);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("loads only the current reader's books", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      await caller.getUserStats();

      expect(mockDb.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: mockUser.id }) }),
      );
    });

    it("loads the progress rows once, with the books", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      await caller.getUserStats();

      expect(mockDb.readingProgress.findMany).not.toHaveBeenCalled();
    });

    it("leaves progress on Private Books out of the stats", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: daysAgo(1), progress: 30 }]),
        bookWithProgress(2, [{ createdAt: daysAgo(0), progress: 80 }], { privacyMode: "PRIVATE" }),
      ]);

      const result = await caller.getUserStats();

      expect(result).toMatchObject({ totalPagesRead: 30, totalActiveDays: 1, isActiveToday: false });
    });

    it("counts progress on books marked private in the stats when includePrivate is true", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: daysAgo(1), progress: 30 }]),
        bookWithProgress(2, [{ createdAt: daysAgo(0), progress: 80 }], { privacyMode: "PRIVATE" }),
      ]);

      const result = await caller.getUserStats({ includePrivate: true });

      expect(result).toMatchObject({ totalPagesRead: 110, totalActiveDays: 2 });
    });

    it("counts progress on books private through a Private Genre in the stats when includePrivate is true", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: daysAgo(1), progress: 30 }]),
        bookWithProgress(2, [{ createdAt: daysAgo(0), progress: 80 }], {
          genres: [{ name: "Erotica", isPrivate: true }],
        }),
      ]);

      const result = await caller.getUserStats({ includePrivate: true });

      expect(result).toMatchObject({ totalPagesRead: 110, totalActiveDays: 2 });
    });

    it("leaves progress on Private Books out of the stats when includePrivate is false", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: daysAgo(1), progress: 30 }]),
        bookWithProgress(2, [{ createdAt: daysAgo(0), progress: 80 }], { privacyMode: "PRIVATE" }),
      ]);

      const result = await caller.getUserStats({ includePrivate: false });

      expect(result).toMatchObject({ totalPagesRead: 30, totalActiveDays: 1 });
    });

    it("counts a Read book with no progress entries toward total pages read", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: daysAgo(1), progress: 30 }]),
        bookWithProgress(2, [], { status: "READ", finishedAt: subDays(mockDate, 5) }),
      ]);

      const result = await caller.getUserStats();

      expect(result.totalPagesRead).toBe(130);
    });

    it("leaves a Private Read book with no progress entries out of total pages read", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: daysAgo(1), progress: 30 }]),
        bookWithProgress(2, [], { status: "READ", finishedAt: subDays(mockDate, 5), privacyMode: "PRIVATE" }),
      ]);

      const result = await caller.getUserStats();

      expect(result.totalPagesRead).toBe(30);
    });

    it("judges the current streak against the current time", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [
          { createdAt: daysAgo(3), progress: 10 },
          { createdAt: daysAgo(2), progress: 20 },
        ]),
      ]);

      const result = await caller.getUserStats();

      expect(result.currentStreak).toBe(0);
    });

    it("counts only days that meet the reader's current Streak Minimum toward the streak", async () => {
      const mockUser = createFakeUser({ minimumPagesForStreak: 10 });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [
          { createdAt: daysAgo(1), progress: 30 },
          { createdAt: daysAgo(0), progress: 35 },
        ]),
      ]);

      const result = await caller.getUserStats();

      expect(result.currentStreak).toBe(1);
    });

    it("returns streakThreshold from user", async () => {
      const mockUser = createFakeUser({ minimumPagesForStreak: 25 });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      const result = await caller.getUserStats();

      expect(result.streakThreshold).toBe(25);
    });
  });

  describe("getReadingCalendar", () => {
    const now = new Date("2026-03-10T12:00:00Z");
    const utcReader = createFakeUser({ timezone: "UTC" });

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(now);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("returns only the current year's reading days", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [
          { createdAt: "2025-12-20T12:00:00Z", progress: 10 },
          { createdAt: "2026-02-01T12:00:00Z", progress: 40 },
        ]),
      ]);

      const result = await caller.getReadingCalendar();

      expect(result.days.map((day) => day.date)).toEqual(["2026-02-01"]);
    });

    it("credits a day with the pages since the book's entry from an earlier year", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [
          { createdAt: "2025-12-20T12:00:00Z", progress: 10 },
          { createdAt: "2026-02-01T12:00:00Z", progress: 40 },
        ]),
      ]);

      const result = await caller.getReadingCalendar();

      expect(result.days[0].pages).toBe(30);
    });

    it("names the books read on each day", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 30 }]),
      ]);

      const result = await caller.getReadingCalendar();

      expect(result.days[0].books).toEqual([{ id: 1, title: "Book 1", pages: 30 }]);
    });

    it("leaves books marked private out of the Reading Calendar", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 20 }]),
        bookWithProgress(2, [{ createdAt: "2026-02-01T12:00:00Z", progress: 50 }], { privacyMode: "PRIVATE" }),
      ]);

      const result = await caller.getReadingCalendar();

      expect(result.days).toEqual([
        { date: "2026-02-01", pages: 20, level: 4, books: [{ id: 1, title: "Book 1", pages: 20 }] },
      ]);
    });

    it("leaves books private through a Private Genre out of the Reading Calendar", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: "2026-02-01T12:00:00Z", progress: 20 }], {
          privacyMode: "AUTOMATIC",
          genres: [{ name: "Erotica", isPrivate: true }],
        }),
      ]);

      const result = await caller.getReadingCalendar();

      expect(result.days).toEqual([]);
    });

    it("takes the current year from the reader's stored timezone", async () => {
      // 01:00 UTC on 1 January 2026 is still 31 December 2025 in New York
      vi.setSystemTime(new Date("2026-01-01T01:00:00Z"));
      const mockUser = createFakeUser({ timezone: "America/New_York" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: "2025-12-31T23:00:00Z", progress: 15 }]),
      ]);

      const result = await caller.getReadingCalendar();

      expect(result).toMatchObject({ year: 2025, today: "2025-12-31", days: [{ date: "2025-12-31", pages: 15 }] });
    });
  });

  describe("setStreakThreshold", () => {
    it("updates user's minimumPagesForStreak", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);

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

      const result = await caller.setStreakThreshold(0);

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { minimumPagesForStreak: 0 },
      });
      expect(result.success).toBe(true);
    });
  });

  describe("setTimezone", () => {
    it("updates user's timezone when it has changed", async () => {
      const mockUser = createFakeUser({ timezone: "UTC" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });

      const result = await caller.setTimezone("America/New_York");

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: { timezone: "America/New_York" },
      });
      expect(result).toEqual({ success: true });
    });

    it("does not update user's timezone when it hasn't changed", async () => {
      const mockUser = createFakeUser({ timezone: "America/New_York" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });

      await caller.setTimezone("America/New_York");

      expect(mockDb.user.update).not.toHaveBeenCalled();
    });

    it("rejects empty strings", async () => {
      const { caller } = createMockCaller(userRouter);

      await expect(caller.setTimezone("")).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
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
    // Run setPrivateGenres' transaction on the same client.
    const createSetPrivateGenresCaller = (): ReturnType<typeof createMockCaller<typeof userRouter>> => {
      const mockCaller = createMockCaller(userRouter);
      vi.mocked(mockCaller.mockDb.$transaction).mockImplementation(async (callback) => callback(mockCaller.mockDb));
      return mockCaller;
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

    it("exports only the current user's Genres", async () => {
      const { mockDb, caller, mockUser } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingGoal.findMany).mockResolvedValue([]);

      await caller.getExportData();

      expect(mockDb.genre.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: mockUser.id } }));
    });

    it("leaves the reading stats out of the export", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([]);
      vi.mocked(mockDb.readingGoal.findMany).mockResolvedValue([]);

      const exported = await caller.getExportData();

      expect(exported).not.toHaveProperty("userStats");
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

    // Exports made before dnfAt was retired (ADR 0006) carry it on each book; `legacyDnfAt` writes it back in.
    function withLegacyDnfAt(exported: { books: Record<string, unknown>[] }, legacyDnfAt?: Date): void {
      if (legacyDnfAt) exported.books.forEach((book) => (book.dnfAt = legacyDnfAt.toISOString()));
    }

    async function importExportedBook(book: ReturnType<typeof createFakeBook>, legacyDnfAt?: Date): Promise<MockDb> {
      const mockUser = createFakeUser({ id: "cluser000000001", name: "Test User" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });
      mockImportTransaction(mockDb);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([{ ...book, userId: mockUser.id }]);

      const exported = JSON.parse(JSON.stringify(await caller.getExportData()));
      withLegacyDnfAt(exported, legacyDnfAt);
      await caller.importData({ format: "json", data: { json: exported } });
      return mockDb;
    }

    it("drops finishedAt from a non-READ book imported from JSON", async () => {
      const mockDb = await importExportedBook(createFakeBook({ status: "DNF", finishedAt }));

      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "DNF", finishedAt: null }),
      });
    });

    it("writes no dnfAt to a DNF book imported from a CSV export that has the column", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({ format: "csv", data: { books: [csvBookRow("DNF")] } });

      expect(vi.mocked(mockDb.book.create).mock.calls[0]![0].data).not.toHaveProperty("dnfAt");
    });

    it("imports a CSV book from an export without a dnfAt column", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);
      const { dnfAt: _dnfAt, ...rowWithoutDnfAt } = csvBookRow("DNF");

      await caller.importData({ format: "csv", data: { books: [rowWithoutDnfAt] } });

      expect(mockDb.book.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ status: "DNF" }),
      });
    });

    async function importExportedProgress(stripKind: boolean): Promise<MockDb> {
      const mockUser = createFakeUser({ id: "cluser000000001", name: "Test User" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });
      mockImportTransaction(mockDb);
      const book = createFakeBook({ id: 1, status: "DNF", userId: mockUser.id });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([book]);
      vi.mocked(mockDb.readingProgress.findMany).mockResolvedValue([
        {
          ...createFakeReadingProgress({
            id: "clprogress00001",
            userId: mockUser.id,
            bookId: book.id,
            progress: 40,
            kind: "ABANDONMENT",
            createdAt: dnfAt,
            updatedAt: dnfAt,
          }),
          book: { id: book.id, title: book.title, author: book.author },
        } as never,
      ]);

      const exported = JSON.parse(JSON.stringify(await caller.getExportData()));
      withLegacyDnfAt(exported, dnfAt);
      if (stripKind) {
        exported.readingProgress.forEach((entry: { kind?: string }) => delete entry.kind);
      }
      await caller.importData({ format: "json", data: { json: exported } });
      return mockDb;
    }

    it("keeps the kind of each history entry imported from JSON", async () => {
      const mockDb = await importExportedProgress(false);

      expect(mockDb.readingProgress.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ progress: 40, kind: "ABANDONMENT" }),
      });
    });

    it("imports a JSON history entry without a kind as plain progress", async () => {
      const mockDb = await importExportedProgress(true);

      expect(mockDb.readingProgress.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ progress: 40, kind: "PROGRESS" }),
      });
    });

    it("records an Abandonment at dnfAt for a DNF book from a JSON export that predates entry kinds", async () => {
      const mockDb = await importExportedBook(createFakeBook({ status: "DNF", progress: 40 }), dnfAt);

      expect(mockDb.readingProgress.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ progress: 40, kind: "ABANDONMENT", createdAt: dnfAt }),
      });
    });

    it("records no second Abandonment when the JSON export already holds one at the book's dnfAt", async () => {
      const mockDb = await importExportedProgress(false);

      expect(mockDb.readingProgress.create).toHaveBeenCalledTimes(1);
    });

    function csvProgressRow(kind?: "PROGRESS" | "ABANDONMENT"): z.input<typeof progressCSVSchema> {
      return {
        id: "cjld2cjxh0000qzrmn831i7rn",
        bookId: "1",
        bookTitle: "The Left Hand of Darkness",
        bookAuthor: "Ursula K. Le Guin",
        progress: "40",
        kind,
        comments: "",
        createdAt: dnfAt.toISOString(),
      };
    }

    it("keeps the kind of each history entry imported from CSV", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({
        format: "csv",
        data: { books: [csvBookRow("DNF")], progress: [csvProgressRow("ABANDONMENT")] },
      });

      expect(mockDb.readingProgress.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ kind: "ABANDONMENT", createdAt: dnfAt }),
      });
    });

    it("imports a CSV history entry without a kind as plain progress", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({
        format: "csv",
        data: { books: [csvBookRow("READING")], progress: [csvProgressRow()] },
      });

      expect(mockDb.readingProgress.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ kind: "PROGRESS" }),
      });
    });

    it("records an Abandonment at dnfAt for a DNF book from a CSV export that predates entry kinds", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({ format: "csv", data: { books: [csvBookRow("DNF")] } });

      expect(mockDb.readingProgress.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ progress: 40, kind: "ABANDONMENT", createdAt: dnfAt }),
      });
    });

    it("records no second Abandonment when the CSV history already holds one at the book's dnfAt", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);

      await caller.importData({
        format: "csv",
        data: { books: [csvBookRow("DNF")], progress: [csvProgressRow("ABANDONMENT")] },
      });

      expect(mockDb.readingProgress.create).toHaveBeenCalledTimes(1);
    });

    it("writes no dnfAt to a DNF book imported from a JSON export that carries one", async () => {
      const mockDb = await importExportedBook(createFakeBook({ status: "DNF" }), dnfAt);

      expect(vi.mocked(mockDb.book.create).mock.calls[0]![0].data).not.toHaveProperty("dnfAt");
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

    it("imports the books of an older export that still carries reading stats", async () => {
      const mockUser = createFakeUser({ id: "cluser000000001", name: "Test User" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser });
      mockImportTransaction(mockDb);
      vi.mocked(mockDb.book.findMany).mockResolvedValue([createFakeBook({ userId: mockUser.id })]);
      const exported = JSON.parse(JSON.stringify(await caller.getExportData()));
      const olderExport = {
        ...exported,
        userStats: {
          id: "clstats00000001",
          currentStreak: 3,
          longestStreak: 12,
          lastQualifyingReadingDate: "2025-02-01T00:00:00.000Z",
          lastReadingDate: "2025-02-01T00:00:00.000Z",
          totalPagesRead: 412,
          totalActiveDays: 20,
          updatedAt: "2025-02-01T00:00:00.000Z",
        },
      };

      await caller.importData({ format: "json", data: { json: olderExport } });

      expect(mockDb.book.create).toHaveBeenCalledTimes(1);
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

    describe("when a row fails to save", () => {
      const secondBookRow = (): z.input<typeof bookCSVSchema> => ({
        ...csvBookRow("READING"),
        title: "The Dispossessed",
        calibreId: "318",
      });

      it("rejects with a message naming the failing row", async () => {
        const { mockDb, caller } = createMockCaller(userRouter);
        mockImportTransaction(mockDb);
        vi.mocked(mockDb.book.create).mockRejectedValue(new Error("connection lost"));

        await expect(caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } })).rejects.toThrow(
          `Couldn't import book "The Left Hand of Darkness". Nothing was imported.`,
        );
      });

      it("explains a unique constraint conflict without exposing the database message", async () => {
        const { mockDb, caller } = createMockCaller(userRouter);
        mockImportTransaction(mockDb);
        vi.mocked(mockDb.book.create).mockRejectedValue(
          Object.assign(new Error("Unique constraint failed on the fields: (`isbn`,`userId`)"), { code: "P2002" }),
        );

        await expect(
          caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } }),
        ).rejects.toHaveProperty(
          "message",
          `Couldn't import book "The Left Hand of Darkness": it conflicts with something already in your library. Nothing was imported.`,
        );
      });

      it("keeps the database message out of the reader-facing message", async () => {
        const { mockDb, caller } = createMockCaller(userRouter);
        mockImportTransaction(mockDb);
        vi.mocked(mockDb.book.create).mockRejectedValue(new Error("connection lost to db host"));

        await expect(
          caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } }),
        ).rejects.not.toThrow(/connection lost/);
      });

      it("rejects with INTERNAL_SERVER_ERROR for an unexpected failure", async () => {
        const { mockDb, caller } = createMockCaller(userRouter);
        mockImportTransaction(mockDb);
        vi.mocked(mockDb.book.create).mockRejectedValue(new Error("connection lost"));

        await expect(
          caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } }),
        ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
      });

      it("rejects with BAD_REQUEST for a unique constraint conflict", async () => {
        const { mockDb, caller } = createMockCaller(userRouter);
        mockImportTransaction(mockDb);
        vi.mocked(mockDb.book.create).mockRejectedValue(
          Object.assign(new Error("Unique constraint failed"), { code: "P2002" }),
        );

        await expect(
          caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      });

      it("does not attempt the rows after the failing row", async () => {
        const { mockDb, caller } = createMockCaller(userRouter);
        mockImportTransaction(mockDb);
        vi.mocked(mockDb.book.create).mockRejectedValue(new Error("connection lost"));

        await caller
          .importData({ format: "csv", data: { books: [csvBookRow("READING"), secondBookRow()] } })
          .catch(() => undefined);

        expect(mockDb.book.create).toHaveBeenCalledTimes(1);
      });

      it("names a failing goal by its year", async () => {
        const { mockDb, caller } = createMockCaller(userRouter);
        mockImportTransaction(mockDb);
        vi.mocked(mockDb.readingGoal.upsert).mockRejectedValue(new Error("connection lost"));

        await expect(
          caller.importData({
            format: "csv",
            data: { goals: [{ id: "cjld2cjxh0000qzrmn831i7rn", year: "2025", goal: "20" }] },
          }),
        ).rejects.toThrow(/goal for 2025/);
      });
    });

    it("replaces a failure outside any row with a generic message that hides the raw error", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      vi.mocked(mockDb.$transaction).mockRejectedValue(new Error("commit failed at db host 10.0.0.5"));

      const result = caller.importData({ format: "csv", data: { books: [csvBookRow("READING")] } });

      await expect(result).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        message: "Import failed. Nothing was imported.",
      });
    });

    it("counts a CSV progress row whose book does not exist as skipped", async () => {
      const { mockDb, caller } = createMockCaller(userRouter);
      mockImportTransaction(mockDb);
      vi.mocked(mockDb.book.findFirst).mockResolvedValue(null);

      const result = await caller.importData({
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

      expect(result.skipped.progress).toBe(1);
    });
  });

  describe("getDashboardCharts", () => {
    const now = new Date("2026-03-10T12:00:00Z");
    const utcReader = createFakeUser({ timezone: "UTC" });

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(now);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const weekOf = (
      result: { weeklyPages: { weekStart: string; pages: number }[] },
      weekStart: string,
    ): { weekStart: string; pages: number } | undefined =>
      result.weeklyPages.find((week) => week.weekStart === weekStart);

    it("returns the weeks oldest first, ending with the current week", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      const { weeklyPages } = await caller.getDashboardCharts();

      expect(weeklyPages.map((week) => week.weekStart)).toEqual([...weeklyPages.map((week) => week.weekStart)].sort());
      expect(weeklyPages).toHaveLength(12);
      expect(weeklyPages.at(-1)?.weekStart).toBe("2026-03-09");
    });

    it("marks only the current week partial", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      const { weeklyPages } = await caller.getDashboardCharts();

      expect(weeklyPages.filter((week) => week.isCurrentWeek).map((week) => week.weekStart)).toEqual(["2026-03-09"]);
    });

    it("groups Pages Read into Monday-start weeks either side of Sunday midnight in the reader's timezone", async () => {
      const reader = createFakeUser({ timezone: "Europe/Stockholm" });
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: reader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [
          { createdAt: "2026-03-08T22:30:00Z", progress: 10 },
          { createdAt: "2026-03-08T23:30:00Z", progress: 30 },
        ]),
      ]);

      const result = await caller.getDashboardCharts();

      expect(weekOf(result, "2026-03-02")?.pages).toBe(10);
      expect(weekOf(result, "2026-03-09")?.pages).toBe(20);
    });

    it("leaves the current week out of the rolling average", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      const { weeklyPages } = await caller.getDashboardCharts();

      expect(weeklyPages.at(-1)?.rollingAverage).toBeNull();
    });

    it("leaves weeks without three earlier weeks out of the rolling average", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([]);

      const { weeklyPages } = await caller.getDashboardCharts();

      expect(weeklyPages.slice(0, 3).map((week) => week.rollingAverage)).toEqual([null, null, null]);
      expect(weeklyPages[3].rollingAverage).not.toBeNull();
    });

    it("reports the current week's pages as the dashboard's Pages this week", async () => {
      const entries = [
        { createdAt: "2026-03-03T12:00:00Z", progress: 20 },
        { createdAt: "2026-03-09T09:00:00Z", progress: 35 },
        { createdAt: "2026-03-10T09:00:00Z", progress: 60 },
      ];
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([bookWithProgress(1, entries)]);
      const book = createFakeBook({ id: 1, pageCount: 100 });

      const result = await caller.getDashboardCharts();

      const { pagesThisWeek } = calculateWeeklyStats(
        entries.map(({ createdAt, progress }) => ({
          ...createFakeReadingProgress({ bookId: 1, progress, createdAt: new Date(createdAt) }),
          book,
        })),
        "UTC",
      );
      expect(weekOf(result, "2026-03-09")?.pages).toBe(pagesThisWeek);
    });

    it("credits pages read again after a Restart", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      const restarted = bookWithProgress(1, [
        { createdAt: "2026-03-03T12:00:00Z", progress: 50 },
        { createdAt: "2026-03-05T12:00:00Z", progress: 20 },
      ]);
      restarted.readingProgresses.splice(1, 0, {
        bookId: 1,
        progress: 0,
        kind: "RESTART",
        createdAt: new Date("2026-03-04T12:00:00Z"),
      });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([restarted]);

      const result = await caller.getDashboardCharts();

      expect(weekOf(result, "2026-03-02")?.pages).toBe(70);
    });

    it("credits pages read in an Abandoned Book", async () => {
      const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
      vi.mocked(mockDb.book.findMany).mockResolvedValue([
        bookWithProgress(1, [{ createdAt: "2026-03-03T12:00:00Z", progress: 25 }], { status: "DNF" }),
      ]);

      const result = await caller.getDashboardCharts();

      expect(weekOf(result, "2026-03-02")?.pages).toBe(25);
    });

    describe("goalPace", () => {
      const finishedBook = (id: number, finishedAt: string, overrides: FakeBookOverrides = {}): FakeBookWithProgress =>
        bookWithProgress(id, [], { status: "READ", finishedAt: new Date(finishedAt), pageCount: 300, ...overrides });

      const setup = (
        books: FakeBookWithProgress[],
        { goal = 24, user = utcReader }: { goal?: number | null; user?: ReturnType<typeof createFakeUser> } = {},
      ): ReturnType<typeof createMockCaller<typeof userRouter>> => {
        const mocked = createMockCaller(userRouter, { mockUser: user });
        vi.mocked(mocked.mockDb.book.findMany).mockResolvedValue(books);
        vi.mocked(mocked.mockDb.readingGoal.findUnique).mockResolvedValue(
          goal === null ? null : createFakeReadingGoal({ year: 2026, goal }),
        );
        return mocked;
      };

      const finishedOn = (
        result: { goalPace: { points: { date: string; finished: number | null }[] } },
        date: string,
      ): number | null | undefined => result.goalPace.points.find((point) => point.date === date)?.finished;

      it("returns no goal when none is set for the current year", async () => {
        const { caller } = setup([], { goal: null });

        const { goalPace } = await caller.getDashboardCharts();

        expect(goalPace.goal).toBeNull();
      });

      it("returns the goal set for the current year", async () => {
        const { caller, mockDb } = setup([], { goal: 24 });

        const { goalPace } = await caller.getDashboardCharts();

        expect(goalPace.goal).toBe(24);
        expect(mockDb.readingGoal.findUnique).toHaveBeenCalledWith(
          expect.objectContaining({ where: { userId_year: { userId: utcReader.id, year: 2026 } } }),
        );
      });

      it("returns one point per day of the reader's year", async () => {
        const { caller } = setup([]);

        const { goalPace } = await caller.getDashboardCharts();

        expect(goalPace.points).toHaveLength(365);
        expect(goalPace.points[0].date).toBe("2026-01-01");
        expect(goalPace.points.at(-1)?.date).toBe("2026-12-31");
      });

      it("expects the goal scaled by the day of the year on each date", async () => {
        const { caller } = setup([], { goal: 73 });

        const { goalPace } = await caller.getDashboardCharts();

        expect(goalPace.points[99].expected).toBe(20);
        expect(goalPace.points.at(-1)?.expected).toBe(73);
      });

      it("steps the count up on each day a book was finished", async () => {
        const { caller } = setup([
          finishedBook(1, "2026-02-01T12:00:00Z"),
          finishedBook(2, "2026-02-01T18:00:00Z"),
          finishedBook(3, "2026-02-05T12:00:00Z"),
        ]);

        const result = await caller.getDashboardCharts();

        expect([
          finishedOn(result, "2026-01-31"),
          finishedOn(result, "2026-02-01"),
          finishedOn(result, "2026-02-04"),
          finishedOn(result, "2026-02-05"),
        ]).toEqual([0, 2, 2, 3]);
      });

      it("leaves the reader's count empty for days after today", async () => {
        const { caller } = setup([finishedBook(1, "2026-02-01T12:00:00Z")]);

        const result = await caller.getDashboardCharts();

        expect([finishedOn(result, "2026-03-10"), finishedOn(result, "2026-03-11")]).toEqual([1, null]);
      });

      it("counts only books that meet the Reading Threshold", async () => {
        const reader = createFakeUser({ timezone: "UTC", defaultReadingThreshold: 100 });
        const { caller } = setup(
          [
            finishedBook(1, "2026-02-01T12:00:00Z", { pageCount: 99 }),
            finishedBook(2, "2026-02-02T12:00:00Z", { pageCount: 100 }),
            finishedBook(3, "2026-02-03T12:00:00Z", { pageCount: null }),
          ],
          { user: reader },
        );

        const result = await caller.getDashboardCharts();

        expect(finishedOn(result, "2026-03-10")).toBe(1);
      });

      it("leaves out books that are not read", async () => {
        const { caller } = setup([
          finishedBook(1, "2026-02-01T12:00:00Z", { status: "DNF" }),
          finishedBook(2, "2026-02-02T12:00:00Z", { status: "READING" }),
        ]);

        const result = await caller.getDashboardCharts();

        expect(finishedOn(result, "2026-03-10")).toBe(0);
      });

      it("leaves out books finished in another year", async () => {
        const { caller } = setup([finishedBook(1, "2025-12-20T12:00:00Z")]);

        const result = await caller.getDashboardCharts();

        expect(finishedOn(result, "2026-03-10")).toBe(0);
      });

      it("dates a finish on the day it falls in the reader's timezone", async () => {
        const reader = createFakeUser({ timezone: "Europe/Stockholm" });
        const { caller } = setup([finishedBook(1, "2026-02-01T23:30:00Z")], { user: reader });

        const result = await caller.getDashboardCharts();

        expect([finishedOn(result, "2026-02-01"), finishedOn(result, "2026-02-02")]).toEqual([0, 1]);
      });

      it("counts a finish late on the last evening of the year in local time on the last day of the year", async () => {
        vi.setSystemTime(new Date("2026-12-31T22:45:00Z"));
        const reader = createFakeUser({ timezone: "Europe/Stockholm" });
        const { caller } = setup([finishedBook(1, "2026-12-31T22:30:00Z")], { user: reader });

        const result = await caller.getDashboardCharts();

        expect(finishedOn(result, "2026-12-31")).toBe(1);
      });

      it("counts a finish that is already the new year in local time in the new year", async () => {
        vi.setSystemTime(new Date("2027-01-01T10:00:00Z"));
        const reader = createFakeUser({ timezone: "Europe/Stockholm" });
        const { caller } = setup([finishedBook(1, "2026-12-31T23:30:00Z")], { user: reader });

        const result = await caller.getDashboardCharts();

        expect(finishedOn(result, "2027-01-01")).toBe(1);
      });

      it("ends on the count the reading goal card shows", async () => {
        const { caller } = setup([
          finishedBook(1, "2026-02-01T12:00:00Z"),
          finishedBook(2, "2026-03-01T12:00:00Z", { pageCount: 10 }),
          finishedBook(3, "2025-12-31T12:00:00Z"),
          finishedBook(4, "2026-03-05T12:00:00Z"),
        ]);

        const { goalPace } = await caller.getDashboardCharts();
        const { booksFinishedByYear } = await caller.getYearlyBookStats();

        const todayPoint = goalPace.points.find((point) => point.date === "2026-03-10");
        expect(todayPoint?.finished).toBe(booksFinishedByYear.find(({ year }) => year === 2026)?.count);
      });

      describe("Private Books", () => {
        const privateBooks = (): FakeBookWithProgress[] => [
          finishedBook(1, "2026-02-01T12:00:00Z"),
          finishedBook(2, "2026-02-02T12:00:00Z", { privacyMode: "PRIVATE" }),
        ];

        it("leaves Private Books out when includePrivate is false", async () => {
          const { caller } = setup(privateBooks());

          const result = await caller.getDashboardCharts({ includePrivate: false });

          expect(finishedOn(result, "2026-03-10")).toBe(1);
        });

        it("includes Private Books when includePrivate is true", async () => {
          const { caller } = setup(privateBooks());

          const result = await caller.getDashboardCharts({ includePrivate: true });

          expect(finishedOn(result, "2026-03-10")).toBe(2);
        });
      });
    });

    describe("booksPerMonth", () => {
      const finishedBook = (id: number, finishedAt: string, overrides: FakeBookOverrides = {}): FakeBookWithProgress =>
        bookWithProgress(id, [], { status: "READ", finishedAt: new Date(finishedAt), pageCount: 300, ...overrides });

      const setup = (
        books: FakeBookWithProgress[],
        user = utcReader,
      ): ReturnType<typeof createMockCaller<typeof userRouter>> => {
        const mocked = createMockCaller(userRouter, { mockUser: user });
        vi.mocked(mocked.mockDb.book.findMany).mockResolvedValue(books);
        vi.mocked(mocked.mockDb.readingGoal.findUnique).mockResolvedValue(null);
        return mocked;
      };

      const monthOf = (
        result: { booksPerMonth: { months: { month: number; thisYear: number; lastYear: number }[] } },
        month: number,
      ): { thisYear: number; lastYear: number } | undefined =>
        result.booksPerMonth.months.find((entry) => entry.month === month);

      it("returns twelve months, January first", async () => {
        const { caller } = setup([]);

        const { booksPerMonth } = await caller.getDashboardCharts();

        expect(booksPerMonth.months.map((entry) => entry.month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
      });

      it("counts this year's and last year's finishes in the month they fall in", async () => {
        const { caller } = setup([
          finishedBook(1, "2026-02-01T12:00:00Z"),
          finishedBook(2, "2026-02-20T12:00:00Z"),
          finishedBook(3, "2025-02-10T12:00:00Z"),
          finishedBook(4, "2025-11-10T12:00:00Z"),
        ]);

        const result = await caller.getDashboardCharts();

        expect([monthOf(result, 2), monthOf(result, 11)]).toEqual([
          { thisYear: 2, lastYear: 1, month: 2, isCurrentMonth: false },
          { thisYear: 0, lastYear: 1, month: 11, isCurrentMonth: false },
        ]);
      });

      it("counts only books that meet the current Reading Threshold in both years", async () => {
        const reader = createFakeUser({ timezone: "UTC", defaultReadingThreshold: 100 });
        const { caller } = setup(
          [
            finishedBook(1, "2026-02-01T12:00:00Z", { pageCount: 99 }),
            finishedBook(2, "2026-02-02T12:00:00Z", { pageCount: 100 }),
            finishedBook(3, "2025-02-01T12:00:00Z", { pageCount: 99 }),
            finishedBook(4, "2025-02-02T12:00:00Z", { pageCount: 100 }),
          ],
          reader,
        );

        const result = await caller.getDashboardCharts();

        expect(monthOf(result, 2)).toMatchObject({ thisYear: 1, lastYear: 1 });
      });

      it("places a finish late on a month's last day in local time in that month although UTC has moved on", async () => {
        const reader = createFakeUser({ timezone: "America/New_York" });
        const { caller } = setup([finishedBook(1, "2026-02-01T03:30:00Z")], reader);

        const result = await caller.getDashboardCharts();

        expect([monthOf(result, 1)?.thisYear, monthOf(result, 2)?.thisYear]).toEqual([1, 0]);
      });

      it("marks only the current month partial", async () => {
        const { caller } = setup([]);

        const { booksPerMonth } = await caller.getDashboardCharts();

        expect(booksPerMonth.months.filter((entry) => entry.isCurrentMonth).map((entry) => entry.month)).toEqual([3]);
      });

      it("reports last year as having no Finished Books when none meet the threshold", async () => {
        const { caller } = setup([
          finishedBook(1, "2026-02-01T12:00:00Z"),
          finishedBook(2, "2025-02-01T12:00:00Z", { pageCount: 10 }),
          finishedBook(3, "2025-03-01T12:00:00Z", { status: "DNF" }),
        ]);

        const { booksPerMonth } = await caller.getDashboardCharts();

        expect(booksPerMonth.lastYearHasBooks).toBe(false);
      });

      it("reports last year as having Finished Books when there are some", async () => {
        const { caller } = setup([finishedBook(1, "2025-02-01T12:00:00Z")]);

        const { booksPerMonth } = await caller.getDashboardCharts();

        expect(booksPerMonth.lastYearHasBooks).toBe(true);
      });

      it("totals this year's months to the count the reading goal card shows", async () => {
        const { caller } = setup([
          finishedBook(1, "2026-02-01T12:00:00Z"),
          finishedBook(2, "2026-03-01T12:00:00Z", { pageCount: 10 }),
          finishedBook(3, "2025-12-31T12:00:00Z"),
          finishedBook(4, "2026-03-05T12:00:00Z"),
        ]);

        const { booksPerMonth } = await caller.getDashboardCharts();
        const { booksFinishedByYear } = await caller.getYearlyBookStats();

        const total = booksPerMonth.months.reduce((sum, entry) => sum + entry.thisYear, 0);
        expect(total).toBe(booksFinishedByYear.find(({ year }) => year === 2026)?.count);
      });

      describe("Private Books", () => {
        const privateBooks = (): FakeBookWithProgress[] => [
          finishedBook(1, "2026-02-01T12:00:00Z"),
          finishedBook(2, "2026-02-02T12:00:00Z", { privacyMode: "PRIVATE" }),
        ];

        it("leaves Private Books out when includePrivate is false", async () => {
          const { caller } = setup(privateBooks());

          const result = await caller.getDashboardCharts({ includePrivate: false });

          expect(monthOf(result, 2)?.thisYear).toBe(1);
        });

        it("includes Private Books when includePrivate is true", async () => {
          const { caller } = setup(privateBooks());

          const result = await caller.getDashboardCharts({ includePrivate: true });

          expect(monthOf(result, 2)?.thisYear).toBe(2);
        });
      });
    });

    describe("Private Books", () => {
      const books = (): ReturnType<typeof bookWithProgress>[] => [
        bookWithProgress(1, [{ createdAt: "2026-03-03T12:00:00Z", progress: 20 }]),
        bookWithProgress(2, [{ createdAt: "2026-03-03T12:00:00Z", progress: 50 }], { privacyMode: "PRIVATE" }),
      ];

      it("leaves Private Books out when includePrivate is false", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue(books());

        const result = await caller.getDashboardCharts({ includePrivate: false });

        expect(weekOf(result, "2026-03-02")?.pages).toBe(20);
      });

      it("includes Private Books when includePrivate is true", async () => {
        const { mockDb, caller } = createMockCaller(userRouter, { mockUser: utcReader });
        vi.mocked(mockDb.book.findMany).mockResolvedValue(books());

        const result = await caller.getDashboardCharts({ includePrivate: true });

        expect(weekOf(result, "2026-03-02")?.pages).toBe(70);
      });
    });
  });
});
