import type { Book, ReadingProgress } from "@/generated/prisma/client";

export type ReadingProgressWithProgressSinceLast = ReadingProgress & {
  progressSinceLast: number;
};

export type ReadingProgressWithBook = ReadingProgress & {
  book: Pick<Book, "pageCount" | "id" | "title" | "finishedAt" | "status">;
};

export interface YearlyStats {
  booksFinishedByYear: { year: number; count: number }[];
}
export interface OverallStats {
  activeDays: number;
  totalPagesRead: number;
  averagePagesPerWeek: number;
  weeksActive: number;
}
export interface StreakDetails {
  currentStreak: number;
  longestStreak: number;
  isActiveToday: boolean;
  streakStart: Date | null;
}
