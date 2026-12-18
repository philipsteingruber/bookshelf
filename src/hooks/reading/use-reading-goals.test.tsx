import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useReadingGoals } from "@/hooks/reading/use-reading-goals";
import { createFakeReadingGoal, createMockUseQueryReturn } from "@/lib/test-utils";
import type { BooksFinishedByYear, PagesReadByYear, YearPosition } from "@/lib/types";
import { trpc } from "@/trpc/client";

vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

vi.mock("@/trpc/client", () => {
  const mutation = { mutateAsync: vi.fn(), isPending: false };
  return {
    trpc: {
      useUtils: vi.fn(() => ({
        user: { getReadingGoal: { invalidate: vi.fn() }, getReadingGoalHistory: { invalidate: vi.fn() } },
      })),
      user: {
        getReadingGoal: { useQuery: vi.fn() },
        getReadingGoalHistory: { useQuery: vi.fn() },
        getYearlyBookStats: { useQuery: vi.fn() },
        setReadingGoal: { useMutation: vi.fn(() => mutation) },
        setReadingGoalThreshold: { useMutation: vi.fn(() => mutation) },
      },
    },
  };
});

/** New Year's Day 2027 in the reader's timezone. */
const newYearsDay: YearPosition = { year: 2027, dayOfYear: 1, daysInYear: 365 };

const mockGoalQueries = (goal: number, history: { year: number; goal: number }[]): void => {
  vi.mocked(trpc.user.getReadingGoal.useQuery).mockReturnValue(
    createMockUseQueryReturn({
      data: { readingGoal: createFakeReadingGoal({ goal }), defaultReadingThreshold: 100 },
    }),
  );
  vi.mocked(trpc.user.getReadingGoalHistory.useQuery).mockReturnValue(
    createMockUseQueryReturn({
      data: { readingGoalHistory: history.map((entry) => createFakeReadingGoal(entry)) },
    }),
  );
};

const mockYearlyStats = (data: {
  booksFinishedByYear?: BooksFinishedByYear[];
  pagesReadByYear?: PagesReadByYear[];
  yearPosition?: YearPosition;
}): void => {
  vi.mocked(trpc.user.getYearlyBookStats.useQuery).mockReturnValue(
    createMockUseQueryReturn({
      data: { booksFinishedByYear: [], pagesReadByYear: [], yearPosition: newYearsDay, ...data },
    }),
  );
};

describe("useReadingGoals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The browser clock is still in 2026 while the reader is already in 2027
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T17:00:00Z"));
    mockGoalQueries(20, [{ year: 2027, goal: 20 }]);
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it("counts books read this year in the server's year, not the browser's", () => {
    mockYearlyStats({
      booksFinishedByYear: [
        { year: 2027, count: 0 },
        { year: 2026, count: 30 },
      ],
    });

    const { result } = renderHook(() => useReadingGoals({ includePrivate: false }));

    expect(result.current.booksReadThisYear).toBe(0);
  });

  it("asks for yearly stats that include Private Books when includePrivate is true", () => {
    mockYearlyStats({});

    renderHook(() => useReadingGoals({ includePrivate: true }));

    expect(trpc.user.getYearlyBookStats.useQuery).toHaveBeenCalledWith({ includePrivate: true });
  });

  it("asks for yearly stats that leave out Private Books when includePrivate is false", () => {
    mockYearlyStats({});

    renderHook(() => useReadingGoals({ includePrivate: false }));

    expect(trpc.user.getYearlyBookStats.useQuery).toHaveBeenCalledWith({ includePrivate: false });
  });

  it("shows the server's Pages Read for the current year on the pages card", () => {
    mockYearlyStats({
      pagesReadByYear: [
        { year: 2027, pages: 12 },
        { year: 2026, pages: 9000 },
      ],
    });

    const { result } = renderHook(() => useReadingGoals({ includePrivate: false }));

    expect(result.current.pagesReadThisYear).toBe(12);
  });

  it("projects Pages Read from the server's day of the year", () => {
    mockYearlyStats({ pagesReadByYear: [{ year: 2027, pages: 12 }] });

    const { result } = renderHook(() => useReadingGoals({ includePrivate: false }));

    expect(result.current.onPaceForPages).toBe(12 * 365);
  });

  it("records the goal celebration under the server's year", () => {
    mockGoalQueries(1, [{ year: 2027, goal: 1 }]);
    mockYearlyStats({ booksFinishedByYear: [{ year: 2027, count: 1 }] });

    renderHook(() => useReadingGoals({ includePrivate: false }));

    expect(localStorage.getItem("goal-celebration-2027")).toBe("1");
  });

  it("keeps the goal history when the yearly stats fail to load", () => {
    vi.mocked(trpc.user.getYearlyBookStats.useQuery).mockReturnValue(
      createMockUseQueryReturn({ data: undefined, isError: true }),
    );

    const { result } = renderHook(() => useReadingGoals({ includePrivate: false }));

    expect(result.current.goalHistory.map((entry) => entry.year)).toEqual([2027]);
  });
});
