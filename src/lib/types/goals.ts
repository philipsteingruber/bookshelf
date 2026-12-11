/** Where today falls in its calendar year, in the reader's timezone. */
export interface YearPosition {
  year: number;
  /** 1 on 1 January. */
  dayOfYear: number;
  /** 365, or 366 in a leap year. */
  daysInYear: number;
}

/** One year's Pages Read: the sum of its Reading Calendar days. */
export interface PagesReadByYear {
  year: number;
  pages: number;
}

export interface ReadingGoalStatsOptions {
  booksFinishedByYear: BooksFinishedByYear[];
  pagesReadByYear: PagesReadByYear[];
  /** The user's current reading goal (number of books), or null if not set. */
  readingGoal?: number | null;
  /** Today's place in the reader's year, as the server reports it. */
  yearPosition: YearPosition;
}

export interface ReadingGoalStats {
  currentGoal: number;
  booksReadThisYear: number;
  pagesReadThisYear: number;
  /** Books read by 31 December at this year's pace so far. */
  onPaceForBooks: number;
  /** Pages Read by 31 December at this year's pace so far. */
  onPaceForPages: number;
  progressPercentage: number;
  booksRemaining: number;
  isOnTrack: boolean;
  paceMessage: string;
  expectedAtThisPoint: number;
}

export interface GoalHistoryEntry {
  year: number;
  goal: number;
  actual: number;
  pages: number;
}

export interface BooksFinishedByYear {
  year: number;
  count: number;
}

export interface ReadingGoalHistoryEntry {
  year: number;
  goal: number;
}
export interface EnrichedGoalHistoryEntry extends GoalHistoryEntry {
  progressPercentage: number | null;
  difference: number;
  differenceFromPrevious: number | null;
  expectedAtThisPoint: number | null;
}

export interface BuildGoalHistoryOptions {
  readingGoalHistory: ReadingGoalHistoryEntry[] | null;
  booksFinishedByYear: BooksFinishedByYear[];
  pagesReadByYear: PagesReadByYear[];
}
