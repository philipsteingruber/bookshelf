import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildGoalHistory, calculateReadingGoalStats, checkGoalCelebration, enrichGoalHistory } from "@/lib/reading";
import type { CheckGoalCelebrationParams } from "@/lib/reading/reading-goal-utils";
import { createMockStorage } from "@/lib/test-utils";
import type {
  BooksFinishedByYear,
  EnrichedGoalHistoryEntry,
  GoalHistoryEntry,
  PagesReadByYear,
  ReadingGoalHistoryEntry,
  ReadingGoalStats,
  YearPosition,
} from "@/lib/types";

const currentYear = 2026;
/** 15 January 2026. */
const midJanuary: YearPosition = { year: currentYear, dayOfYear: 15, daysInYear: 365 };
/** 1 July 2026. */
const midYear: YearPosition = { year: currentYear, dayOfYear: 182, daysInYear: 365 };

describe("readingGoalUtils", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("calculateReadingGoalStats", () => {
    const statsFor = ({
      booksFinishedByYear = [],
      pagesReadByYear = [],
      readingGoal = 0,
      position = midJanuary,
    }: {
      booksFinishedByYear?: BooksFinishedByYear[];
      pagesReadByYear?: PagesReadByYear[];
      readingGoal?: number | null;
      position?: YearPosition;
    }): ReadingGoalStats =>
      calculateReadingGoalStats({ booksFinishedByYear, pagesReadByYear, readingGoal, yearPosition: position });

    describe("booksReadThisYear", () => {
      it("takes booksReadThisYear from the current year's finished books", () => {
        const result = statsFor({
          booksFinishedByYear: [
            { year: currentYear - 1, count: 5 },
            { year: currentYear, count: 4 },
          ],
        });

        expect(result.booksReadThisYear).toEqual(4);
      });

      it("returns 0 when no books finished in current year", () => {
        const result = statsFor({ booksFinishedByYear: [{ year: currentYear - 1, count: 3 }] });

        expect(result.booksReadThisYear).toEqual(0);
      });

      it("returns 0 when booksFinishedByYear is empty", () => {
        const result = statsFor({});

        expect(result.booksReadThisYear).toEqual(0);
      });

      describe("with a clock in a different year", () => {
        beforeEach(() => {
          vi.useFakeTimers();
          vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
        });
        afterEach(() => {
          vi.useRealTimers();
        });

        it("takes the current year from the given year position, not the clock", () => {
          const result = statsFor({
            booksFinishedByYear: [
              { year: 2026, count: 30 },
              { year: 2027, count: 0 },
            ],
            position: { year: 2027, dayOfYear: 1, daysInYear: 365 },
          });

          expect(result.booksReadThisYear).toEqual(0);
        });
      });
    });

    describe("pagesReadThisYear", () => {
      it("takes pagesReadThisYear from the current year's Pages Read", () => {
        const result = statsFor({
          pagesReadByYear: [
            { year: currentYear, pages: 1234 },
            { year: currentYear - 1, pages: 9000 },
          ],
        });

        expect(result.pagesReadThisYear).toEqual(1234);
      });

      it("returns 0 pagesReadThisYear when the current year has no Pages Read entry", () => {
        const result = statsFor({ pagesReadByYear: [{ year: currentYear - 1, pages: 9000 }] });

        expect(result.pagesReadThisYear).toEqual(0);
      });
    });

    describe("onPaceForBooks", () => {
      it("projects this year's books across the whole year at the pace so far", () => {
        const result = statsFor({
          booksFinishedByYear: [{ year: currentYear, count: 3 }],
          position: { year: currentYear, dayOfYear: 73, daysInYear: 365 },
        });

        expect(result.onPaceForBooks).toEqual(15);
      });
    });

    describe("onPaceForPages", () => {
      it("projects this year's Pages Read across the whole year at the pace so far", () => {
        const result = statsFor({
          pagesReadByYear: [{ year: currentYear, pages: 1000 }],
          position: { year: currentYear, dayOfYear: 73, daysInYear: 365 },
        });

        expect(result.onPaceForPages).toEqual(5000);
      });

      it("projects across the extra day of a leap year", () => {
        const result = statsFor({
          pagesReadByYear: [{ year: 2028, pages: 100 }],
          position: { year: 2028, dayOfYear: 61, daysInYear: 366 },
        });

        expect(result.onPaceForPages).toEqual(600);
      });
    });

    describe("progressPercentage", () => {
      it("calculates progressPercentage as rounded percentage of goal", () => {
        const result = statsFor({ booksFinishedByYear: [{ year: currentYear, count: 2 }], readingGoal: 3 });

        expect(result.progressPercentage).toEqual(67);
      });

      it("returns 0 for progressPercentage when goal is 0", () => {
        const result = statsFor({ readingGoal: 0 });

        expect(result.progressPercentage).toEqual(0);
      });

      it("returns 0 for progressPercentage when goal is null", () => {
        const result = statsFor({ readingGoal: null });

        expect(result.progressPercentage).toEqual(0);
      });

      it("allows progressPercentage over 100% when exceeding goal", () => {
        const result = statsFor({ booksFinishedByYear: [{ year: currentYear, count: 2 }], readingGoal: 1 });

        expect(result.progressPercentage).toEqual(200);
      });
    });

    describe("booksRemaining", () => {
      it("calculates booksRemaining as the books still needed to reach the goal", () => {
        const result = statsFor({ booksFinishedByYear: [{ year: currentYear, count: 1 }], readingGoal: 2 });

        expect(result.booksRemaining).toEqual(1);
      });

      it("never returns negative booksRemaining", () => {
        const result = statsFor({ booksFinishedByYear: [{ year: currentYear, count: 10 }], readingGoal: 5 });

        expect(result.booksRemaining).toEqual(0);
      });
    });

    describe("isOnTrack", () => {
      it("sets isOnTrack true when books read >= expected at this point in year", () => {
        const result = statsFor({ booksFinishedByYear: [{ year: currentYear, count: 1 }], readingGoal: 2 });

        expect(result.isOnTrack).toEqual(true);
      });

      it("sets isOnTrack false when behind expected pace", () => {
        const result = statsFor({ booksFinishedByYear: [{ year: currentYear, count: 1 }], readingGoal: 400 });

        expect(result.isOnTrack).toEqual(false);
      });
    });

    describe("expectedAtThisPoint", () => {
      it("calculates expectedAtThisPoint from the given day of the year", () => {
        const result = statsFor({ readingGoal: 365, position: { year: currentYear, dayOfYear: 1, daysInYear: 365 } });

        expect(result.expectedAtThisPoint).toEqual(1);
      });

      it("returns expectedAtThisPoint of 0 when goal is 0", () => {
        const result = statsFor({ readingGoal: 0 });

        expect(result.expectedAtThisPoint).toEqual(0);
      });
    });

    describe("paceMessage", () => {
      it("returns encouraging paceMessage when on track", () => {
        const result = statsFor({ booksFinishedByYear: [{ year: currentYear, count: 1 }], readingGoal: 1 });

        expect(result.paceMessage).toEqual("On pace, keep going!");
      });

      it("returns a 'behind' paceMessage with the shortfall when behind", () => {
        const result = statsFor({ booksFinishedByYear: [{ year: currentYear, count: 1 }], readingGoal: 365 });

        expect(result.paceMessage).toEqual("14 books behind, time to pick it up!");
      });

      it("uses the singular 'book' in paceMessage when one book behind", () => {
        const result = statsFor({ booksFinishedByYear: [{ year: currentYear, count: 14 }], readingGoal: 365 });

        expect(result.paceMessage).toEqual("1 book behind, time to pick it up!");
      });
    });

    describe("currentGoal", () => {
      it("returns the goal value when provided", () => {
        const result = statsFor({ readingGoal: 1 });

        expect(result.currentGoal).toEqual(1);
      });

      it("returns 0 when goal is null", () => {
        const result = statsFor({ readingGoal: null });

        expect(result.currentGoal).toEqual(0);
      });
    });
  });

  describe("buildGoalHistory", () => {
    it("combines goal history with actual book counts per year", () => {
      const readingGoalHistory: ReadingGoalHistoryEntry[] = [{ goal: 1, year: currentYear }];
      const booksFinishedByYear: BooksFinishedByYear[] = [{ count: 1, year: currentYear }];
      const result = buildGoalHistory({
        readingGoalHistory,
        booksFinishedByYear,
        pagesReadByYear: [],
      });

      expect(result[0]).toEqual({
        actual: 1,
        goal: 1,
        year: currentYear,
        pages: 0,
      } satisfies GoalHistoryEntry);
    });

    it("takes each goal year's pages from its Pages Read", () => {
      const result = buildGoalHistory({
        readingGoalHistory: [
          { goal: 1, year: currentYear },
          { goal: 1, year: currentYear - 1 },
        ],
        booksFinishedByYear: [],
        pagesReadByYear: [
          { year: currentYear, pages: 420 },
          { year: currentYear - 1, pages: 6800 },
        ],
      });

      expect(result.map((entry) => entry.pages)).toEqual([420, 6800]);
    });

    it("returns 0 pages for a goal year without Pages Read", () => {
      const result = buildGoalHistory({
        readingGoalHistory: [{ goal: 1, year: currentYear - 3 }],
        booksFinishedByYear: [],
        pagesReadByYear: [{ year: currentYear, pages: 420 }],
      });

      expect(result[0].pages).toEqual(0);
    });

    it("returns 0 for actual count when no books finished that year", () => {
      const readingGoalHistory: ReadingGoalHistoryEntry[] = [{ goal: 1, year: currentYear }];
      const booksFinishedByYear: BooksFinishedByYear[] = [{ count: 0, year: currentYear }];
      const result = buildGoalHistory({
        readingGoalHistory,
        booksFinishedByYear,
        pagesReadByYear: [],
      });

      expect(result[0].actual).toEqual(0);
    });

    it("returns empty array when readingGoalHistory is null", () => {
      const booksFinishedByYear = [{ count: 0, year: currentYear }];
      const result = buildGoalHistory({
        readingGoalHistory: null,
        booksFinishedByYear,
        pagesReadByYear: [],
      });
      expect(result).toEqual([]);
    });

    it("returns empty array when readingGoalHistory is empty", () => {
      const booksFinishedByYear = [{ count: 0, year: currentYear }];
      const result = buildGoalHistory({
        readingGoalHistory: [],
        booksFinishedByYear,
        pagesReadByYear: [],
      });
      expect(result).toEqual([]);
    });

    it("preserves order from readingGoalHistory", () => {
      const readingGoalHistory: ReadingGoalHistoryEntry[] = [
        { goal: 1, year: currentYear - 1 },
        { goal: 1, year: currentYear },
      ];
      const booksFinishedByYear: BooksFinishedByYear[] = [{ count: 0, year: currentYear }];
      const result = buildGoalHistory({
        readingGoalHistory,
        booksFinishedByYear,
        pagesReadByYear: [],
      });

      expect(result.map((entry) => entry.year)).toEqual([currentYear - 1, currentYear]);
    });

    it("returns 0 for actual count when year is missing from booksFinishedByYear", () => {
      const booksFinishedByYear = [{ count: 1, year: currentYear - 1 }];
      const readingGoalHistory: ReadingGoalHistoryEntry[] = [{ year: currentYear, goal: 0 }];
      const result = buildGoalHistory({
        readingGoalHistory,
        booksFinishedByYear,
        pagesReadByYear: [],
      });
      expect(result.find((entry) => entry.year === currentYear)?.actual).toEqual(0);
    });

    it("handles empty booksFinishedByYear array with non-empty readingGoalHistory", () => {
      const booksFinishedByYear: BooksFinishedByYear[] = [];
      const readingGoalHistory: ReadingGoalHistoryEntry[] = [{ year: currentYear, goal: 0 }];
      const result = buildGoalHistory({
        readingGoalHistory,
        booksFinishedByYear,
        pagesReadByYear: [],
      });
      expect(result.find((entry) => entry.year === currentYear)?.actual).toEqual(0);
    });

    it("handles multiple years where only some have book counts", () => {
      const readingGoalHistory: ReadingGoalHistoryEntry[] = [
        { year: currentYear - 2, goal: 1 },
        { year: currentYear - 1, goal: 1 },
        { year: currentYear, goal: 1 },
      ];
      const booksFinishedByYear: BooksFinishedByYear[] = [
        { year: currentYear - 2, count: 2 },
        { year: currentYear, count: 1 },
      ];

      const result = buildGoalHistory({
        readingGoalHistory,
        booksFinishedByYear,
        pagesReadByYear: [],
      });

      expect(result).toEqual([
        { year: currentYear - 2, goal: 1, actual: 2, pages: 0 },
        { year: currentYear - 1, goal: 1, actual: 0, pages: 0 },
        { year: currentYear, goal: 1, actual: 1, pages: 0 },
      ] satisfies GoalHistoryEntry[]);
    });
  });

  describe("checkGoalCelebration", () => {
    it("celebrates when reaching goal for the first time", () => {
      const mockStorage = createMockStorage(null);
      const onCelebrate = vi.fn();

      const result = checkGoalCelebration({
        isLoading: false,
        booksReadThisYear: 10,
        currentGoal: 10,
        year: currentYear,
        storage: mockStorage,
        onCelebrate,
      } satisfies CheckGoalCelebrationParams);

      expect(result.celebratedGoal).toEqual(10);
    });

    it("does not celebrate while data is loading", () => {
      const mockStorage = createMockStorage(null);
      const onCelebrate = vi.fn();

      checkGoalCelebration({
        isLoading: true,
        booksReadThisYear: 10,
        currentGoal: 10,
        year: currentYear,
        storage: mockStorage,
        onCelebrate,
      } satisfies CheckGoalCelebrationParams);

      expect(onCelebrate).not.toHaveBeenCalled();
    });

    it("does not celebrate when below goal", () => {
      const mockStorage = createMockStorage(null);
      const onCelebrate = vi.fn();

      const result = checkGoalCelebration({
        isLoading: false,
        booksReadThisYear: 5,
        currentGoal: 10,
        year: currentYear,
        storage: mockStorage,
        onCelebrate,
      } satisfies CheckGoalCelebrationParams);

      expect(result.shouldCelebrate).toEqual(false);
    });

    it("does not celebrate when goal is 0 (no goal set)", () => {
      const mockStorage = createMockStorage(null);
      const onCelebrate = vi.fn();

      const result = checkGoalCelebration({
        isLoading: false,
        booksReadThisYear: 10,
        currentGoal: 0,
        year: currentYear,
        storage: mockStorage,
        onCelebrate,
      } satisfies CheckGoalCelebrationParams);

      expect(result.shouldCelebrate).toEqual(false);
    });

    it("does not celebrate duplicate for same goal (storage check)", () => {
      const mockStorage = createMockStorage("10");
      const onCelebrate = vi.fn();

      const result = checkGoalCelebration({
        isLoading: false,
        booksReadThisYear: 10,
        currentGoal: 10,
        year: currentYear,
        storage: mockStorage,
        onCelebrate,
      } satisfies CheckGoalCelebrationParams);

      expect(result.shouldCelebrate).toEqual(false);
    });

    it("celebrates again when a raised goal is reached", () => {
      const mockStorage = createMockStorage("10");
      const onCelebrate = vi.fn();

      checkGoalCelebration({
        isLoading: false,
        booksReadThisYear: 15,
        currentGoal: 15,
        year: currentYear,
        storage: mockStorage,
        onCelebrate,
      } satisfies CheckGoalCelebrationParams);

      expect(onCelebrate).toHaveBeenCalledWith(15);
    });

    it("calls onCelebrate callback with goal when celebrating", () => {
      const mockStorage = createMockStorage(null);
      const onCelebrate = vi.fn();

      checkGoalCelebration({
        isLoading: false,
        booksReadThisYear: 10,
        currentGoal: 10,
        year: currentYear,
        storage: mockStorage,
        onCelebrate,
      } satisfies CheckGoalCelebrationParams);

      expect(onCelebrate).toHaveBeenCalledWith(10);
    });

    it("records the celebration under the given year", () => {
      const mockStorage = createMockStorage(null);
      const onCelebrate = vi.fn();

      checkGoalCelebration({
        isLoading: false,
        booksReadThisYear: 10,
        currentGoal: 10,
        year: 2031,
        storage: mockStorage,
        onCelebrate,
      } satisfies CheckGoalCelebrationParams);

      expect(mockStorage.setItem).toHaveBeenCalledWith("goal-celebration-2031", "10");
    });
  });

  describe("enrichGoalHistory", () => {
    it("returns empty array when given empty input", () => {
      const result = enrichGoalHistory([], midYear);
      expect(result).toEqual([]);
    });

    it("calculates progressPercentage as the rounded share of the goal reached", () => {
      const input: GoalHistoryEntry[] = [{ year: currentYear, goal: 3, actual: 2, pages: 0 }];

      const result = enrichGoalHistory(input, midYear);

      expect(result[0].progressPercentage).toEqual(67);
    });

    it("returns null for progressPercentage when goal is 0", () => {
      const input: GoalHistoryEntry[] = [{ year: currentYear, goal: 0, actual: 5, pages: 0 }];

      const result = enrichGoalHistory(input, midYear);

      expect(result[0].progressPercentage).toBeNull();
    });

    it("calculates difference as actual - goal", () => {
      const input: GoalHistoryEntry[] = [{ year: currentYear, goal: 10, actual: 12, pages: 0 }];

      const result = enrichGoalHistory(input, midYear);

      expect(result[0].difference).toEqual(2);
    });

    it("returns null for differenceFromPrevious for the oldest year", () => {
      const input: GoalHistoryEntry[] = [
        { year: currentYear, goal: 10, actual: 5, pages: 0 },
        { year: currentYear - 1, goal: 10, actual: 8, pages: 0 },
      ];

      const result = enrichGoalHistory(input, midYear);

      const oldestEntry = result.find((e) => e.year === currentYear - 1);
      expect(oldestEntry?.differenceFromPrevious).toBeNull();
    });

    it("calculates differenceFromPrevious as current actual minus previous year's actual", () => {
      const input: GoalHistoryEntry[] = [
        { year: currentYear, goal: 10, actual: 12, pages: 0 },
        { year: currentYear - 1, goal: 10, actual: 8, pages: 0 },
      ];

      const result = enrichGoalHistory(input, midYear);

      const newestEntry = result.find((e) => e.year === currentYear);
      expect(newestEntry?.differenceFromPrevious).toEqual(4);
    });

    it("preserves input order (newest-first in, newest-first out)", () => {
      const input: GoalHistoryEntry[] = [
        { year: currentYear, goal: 10, actual: 5, pages: 0 },
        { year: currentYear - 1, goal: 10, actual: 8, pages: 0 },
        { year: currentYear - 2, goal: 10, actual: 3, pages: 0 },
      ];

      const result = enrichGoalHistory(input, midYear);

      expect(result.map((entry) => entry.year)).toEqual([currentYear, currentYear - 1, currentYear - 2]);
    });

    it("treats a single entry as the oldest year", () => {
      const input: GoalHistoryEntry[] = [{ year: currentYear, goal: 10, actual: 7, pages: 0 }];

      const result = enrichGoalHistory(input, midJanuary);

      expect(result).toEqual([
        {
          year: currentYear,
          goal: 10,
          actual: 7,
          pages: 0,
          progressPercentage: 70,
          difference: -3,
          differenceFromPrevious: null,
          expectedAtThisPoint: 0,
        },
      ] satisfies EnrichedGoalHistoryEntry[]);
    });

    it("computes expectedAtThisPoint for the current year entry from the given day of the year", () => {
      const input: GoalHistoryEntry[] = [{ year: currentYear, goal: 10, actual: 3, pages: 0 }];

      const result = enrichGoalHistory(input, midYear);

      // Math.round(10 / 365 * 182) = 5
      expect(result[0].expectedAtThisPoint).toBe(5);
    });

    it("returns null for expectedAtThisPoint for past year entries", () => {
      const input: GoalHistoryEntry[] = [
        { year: currentYear, goal: 10, actual: 5, pages: 0 },
        { year: currentYear - 1, goal: 10, actual: 8, pages: 0 },
      ];

      const result = enrichGoalHistory(input, midYear);

      const pastEntry = result.find((e) => e.year === currentYear - 1);
      expect(pastEntry?.expectedAtThisPoint).toBeNull();
    });

    it("returns null for expectedAtThisPoint when goal is 0", () => {
      const input: GoalHistoryEntry[] = [{ year: currentYear, goal: 0, actual: 5, pages: 0 }];

      const result = enrichGoalHistory(input, midYear);

      expect(result[0].expectedAtThisPoint).toBeNull();
    });

    it("returns null for expectedAtThisPoint when the reader's year is unknown", () => {
      const input: GoalHistoryEntry[] = [{ year: currentYear, goal: 10, actual: 3, pages: 0 }];

      const result = enrichGoalHistory(input, null);

      expect(result[0].expectedAtThisPoint).toBeNull();
    });
  });
});
