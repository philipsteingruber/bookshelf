import { defineStat } from "./stat-module";

export interface GoalResult {
  target: number;
  met: boolean;
}

export interface BooksFinishedStat {
  count: number;
  /** Absent when the year has no goal row. */
  goal?: GoalResult;
}

/** The year's Finished Book count, measured against its reading goal when it has one. */
export const buildBooksFinishedStat = (finishedBookCount: number, goal: number | null): BooksFinishedStat =>
  goal == null
    ? { count: finishedBookCount }
    : { count: finishedBookCount, goal: { target: goal, met: finishedBookCount >= goal } };

export const booksFinishedStat = defineStat({
  bookSelect: {},
  build: ({ finishedBooks, goal }): { booksFinished: BooksFinishedStat } => ({
    booksFinished: buildBooksFinishedStat(finishedBooks.length, goal),
  }),
});
