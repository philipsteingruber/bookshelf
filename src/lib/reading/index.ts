export {
  aggregateByDay,
  calculateAveragePace,
  calculateTrendline,
  ensureZeroBaseline,
  estimateCompletion,
  formatEstimatedDate,
  formatFullTimestamp,
  formatRelativeDateCompact,
  formatRelativeDatePrecise,
} from "./chart-utils";
export { computeReadingStats, READING_STATS_BOOK_SELECT } from "./compute-reading-stats";
export type { ComputedReadingStats, ReadingStatsSettings } from "./compute-reading-stats";
export {
  getDashboardMaxReadingBooksCount,
  getDashboardMaxReadNextBooksCount,
  getDashboardRecentlyReadBooksCount,
} from "./dashboard-utils";
export { bookUpdateForDeletion, describeHistoryDeletion, planHistoryDeletion } from "./history-deletion";
export type {
  HistoryDeletionContext,
  HistoryDeletionEffect,
  HistoryDeletionEntry,
  HistoryDeletionPlan,
} from "./history-deletion";
export { buildProgressHistoryRows } from "./progress-history-rows";
export type { ProgressHistoryRow } from "./progress-history-rows";
export { currentAttemptReadingRows, isReadingRow, READING_ROW_WHERE, readingRows } from "./progress-kind";
export type { HistoryMarkerKind } from "./progress-kind";
export { validateProgress } from "./progress-validation-utils";
export {
  buildCurrentYearReadingCalendar,
  buildReadingCalendarDays,
  calculatePagesReadByYear,
  sumPagesRead,
  withReadingCalendarLevels,
} from "./reading-calendar";
export { describeReadingCalendarDay } from "./reading-calendar-day-detail";
export type { ReadingCalendarDayDetail, ReadingCalendarDayDetailInput } from "./reading-calendar-day-detail";
export { buildReadingCalendarWeeks, monthIndexOfDateKey, moveReadingCalendarFocus } from "./reading-calendar-layout";
export type { ReadingCalendarWeeks } from "./reading-calendar-layout";
export type {
  CurrentYearReadingCalendar,
  CurrentYearReadingCalendarInput,
  ReadingCalendarBook,
  ReadingCalendarDayBook,
  ReadingCalendarDay,
  ReadingCalendarInput,
  ReadingCalendarLevel,
  ReadingCalendarProgress,
  ReadingCalendarShadedDay,
} from "./reading-calendar";
export {
  buildGoalHistory,
  calculateReadingGoalStats,
  checkGoalCelebration,
  enrichGoalHistory,
} from "./reading-goal-utils";
export {
  calculateDailyStats,
  calculateOverallStats,
  calculateStreakDetails,
  calculateYearlyStats,
  findLongestStreakRun,
  getQualifyingDays,
  getYearInTimezone,
  getYearPositionInTimezone,
  isFinishedBook,
  toDateKey,
  transformProgressHistory,
} from "./reading-stats-utils";
export type { FinishedBook, StreakRun } from "./reading-stats-utils";
export { buildBooksPerMonth } from "./books-per-month";
export type { BooksPerMonth, BooksPerMonthEntry } from "./books-per-month";
export { buildGoalPace, expandGoalPace } from "./goal-pace";
export type { GoalPace, GoalPacePoint } from "./goal-pace";
export { buildRecentPages } from "./recent-pages";
export type { RecentPages } from "./recent-pages";
export { buildWeeklyPages } from "./weekly-pages";
export type { WeeklyPages } from "./weekly-pages";
