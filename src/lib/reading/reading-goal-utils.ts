import type {
  BuildGoalHistoryOptions,
  EnrichedGoalHistoryEntry,
  GoalHistoryEntry,
  ReadingGoalStats,
  ReadingGoalStatsOptions,
  YearPosition,
} from "@/lib/types/goals";

/** The total reached by 31 December if the rest of the year goes at the pace so far. */
const projectToYearEnd = (soFar: number, { dayOfYear, daysInYear }: YearPosition): number =>
  Math.round((soFar / dayOfYear) * daysInYear);

/** How many of `goal` books should be read by today for an even pace across the year. */
const expectedByToday = (goal: number, { dayOfYear, daysInYear }: YearPosition): number =>
  Math.round((goal / daysInYear) * dayOfYear);

/**
 * Calculates reading goal statistics for the reader's current year. The year and day come from
 * `yearPosition`, which the server reports in the reader's timezone, never from the browser clock.
 *
 * @param options.booksFinishedByYear - Yearly Finished Book counts from calculateYearlyStats
 * @param options.pagesReadByYear - Yearly Pages Read, each the sum of that year's Reading Calendar days
 * @param options.readingGoal - The user's current reading goal (number of books), or null if not set
 * @param options.yearPosition - Today's place in the reader's year
 * @returns Calculated statistics including progress, pace, projections and messaging
 */
export function calculateReadingGoalStats({
  booksFinishedByYear,
  pagesReadByYear,
  readingGoal,
  yearPosition,
}: ReadingGoalStatsOptions): ReadingGoalStats {
  const currentGoal = readingGoal ?? 0;
  const booksReadThisYear = booksFinishedByYear.find((b) => b.year === yearPosition.year)?.count ?? 0;
  const pagesReadThisYear = pagesReadByYear.find((p) => p.year === yearPosition.year)?.pages ?? 0;

  const expectedAtThisPoint = currentGoal > 0 ? expectedByToday(currentGoal, yearPosition) : 0;

  const isOnTrack = booksReadThisYear >= expectedAtThisPoint;
  const behind = expectedAtThisPoint - booksReadThisYear;
  const paceMessage = isOnTrack
    ? "On pace, keep going!"
    : `${behind} ${behind === 1 ? "book" : "books"} behind, time to pick it up!`;

  const progressPercentage = currentGoal > 0 ? Math.round((booksReadThisYear / currentGoal) * 100) : 0;
  const booksRemaining = Math.max(0, currentGoal - booksReadThisYear);

  return {
    currentGoal,
    booksReadThisYear,
    pagesReadThisYear,
    onPaceForBooks: projectToYearEnd(booksReadThisYear, yearPosition),
    onPaceForPages: projectToYearEnd(pagesReadThisYear, yearPosition),
    progressPercentage,
    booksRemaining,
    isOnTrack,
    paceMessage,
    expectedAtThisPoint,
  };
}

/**
 * Builds goal history by combining reading goal history with actual book counts and Pages Read.
 *
 * @param options.readingGoalHistory - Array of historical reading goals from the database
 * @param options.booksFinishedByYear - Yearly Finished Book counts from calculateYearlyStats
 * @param options.pagesReadByYear - Yearly Pages Read; a goal year without an entry gets 0 pages
 * @returns Combined history with goal targets, actual counts and Pages Read per year
 */
export function buildGoalHistory({
  readingGoalHistory,
  booksFinishedByYear,
  pagesReadByYear,
}: BuildGoalHistoryOptions): GoalHistoryEntry[] {
  if (!readingGoalHistory) return [];

  return readingGoalHistory.map((entry) => ({
    year: entry.year,
    goal: entry.goal,
    actual: booksFinishedByYear.find((b) => b.year === entry.year)?.count ?? 0,
    pages: pagesReadByYear.find((p) => p.year === entry.year)?.pages ?? 0,
  }));
}

export interface CheckGoalCelebrationParams {
  isLoading: boolean;
  booksReadThisYear: number;
  currentGoal: number;
  /** The reader's current year, as the server reports it. */
  year: number;
  storage?: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
  };
  onCelebrate?: (goal: number) => void;
}

export interface CheckGoalCelebrationResult {
  shouldCelebrate: boolean;
  celebratedGoal: number | null;
}

/**
 * Checks whether a goal celebration should be triggered and handles the side effects.
 *
 * The celebration logic:
 * 1. Skip if data is still loading
 * 2. Skip if user hasn't reached their goal yet
 * 3. Skip if we've already celebrated this goal (or a higher one) this year
 * 4. Otherwise, trigger celebration and record it
 *
 * @param params.isLoading - Whether goal data is still being fetched
 * @param params.booksReadThisYear - Number of books the user has finished this year
 * @param params.currentGoal - The user's reading goal for the year
 * @param params.year - The reader's current year, which keys the once-per-year bookkeeping
 * @param params.storage - Storage interface for persistence (defaults to localStorage)
 * @param params.onCelebrate - Callback to trigger when celebration should happen
 * @returns Object indicating whether celebration was triggered and for which goal
 */
export function checkGoalCelebration({
  isLoading,
  booksReadThisYear,
  currentGoal,
  year,
  storage = typeof window !== "undefined" ? localStorage : { getItem: () => null, setItem: () => {} },
  onCelebrate,
}: CheckGoalCelebrationParams): CheckGoalCelebrationResult {
  // Don't celebrate while data is loading
  if (isLoading) {
    return { shouldCelebrate: false, celebratedGoal: null };
  }

  // Don't celebrate if goal not reached
  if (booksReadThisYear < currentGoal) {
    return { shouldCelebrate: false, celebratedGoal: null };
  }

  // Don't celebrate if goal is 0 (no goal set)
  if (currentGoal <= 0) {
    return { shouldCelebrate: false, celebratedGoal: null };
  }

  const storageKey = `goal-celebration-${year}`;
  const highestCelebrated = parseInt(storage.getItem(storageKey) || "0", 10);

  // Only celebrate if this is a new higher goal
  if (currentGoal > highestCelebrated) {
    storage.setItem(storageKey, currentGoal.toString());
    onCelebrate?.(currentGoal);
    return { shouldCelebrate: true, celebratedGoal: currentGoal };
  }

  return { shouldCelebrate: false, celebratedGoal: null };
}

/**
 * Adds progress, differences and the current year's expected-by-today count to each goal history entry.
 * `yearPosition` is today's place in the reader's year, as the server reports it; while it is unknown (the
 * yearly stats haven't loaded) no entry has an expected-by-today count.
 */
export const enrichGoalHistory = (
  goalHistory: GoalHistoryEntry[],
  yearPosition: YearPosition | null,
): EnrichedGoalHistoryEntry[] => {
  if (goalHistory.length === 0) {
    return [];
  }

  const reversed = goalHistory.toReversed();
  const result = reversed.map((entry, index) => {
    const expectedAtThisPoint =
      yearPosition !== null && entry.year === yearPosition.year && entry.goal > 0
        ? expectedByToday(entry.goal, yearPosition)
        : null;

    return {
      ...entry,
      progressPercentage: entry.goal === 0 ? null : Math.round((entry.actual / entry.goal) * 100),
      difference: entry.actual - entry.goal,
      differenceFromPrevious: index === 0 ? null : entry.actual - reversed[index - 1].actual,
      expectedAtThisPoint,
    };
  });

  return result.toReversed();
};
