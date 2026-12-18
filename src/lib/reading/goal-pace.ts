import { getDayOfYear, getDaysInYear } from "date-fns";

import type { Book } from "@/generated/prisma/client";

import { isFinishedBook, toDateKey } from "./reading-stats-utils";

export interface GoalPaceInput {
  now: Date;
  timezone: string;
  /** The Reading Threshold a book's page count must meet to be a Finished Book. */
  threshold: number;
  /** The goal for the reader's current year; null when none is set. */
  goal: number | null;
  /** Callers filter out Private Books before calling. */
  books: Pick<Book, "status" | "finishedAt" | "pageCount">[];
}

export interface GoalPacePoint {
  /** YYYY-MM-DD in the reader's timezone. */
  date: string;
  /** Finished Books so far this year, up to and including this day; null for days still to come. */
  finished: number | null;
  /** The count a steady pace toward the goal gives by this day: goal × (day of year / days in year); null without a goal. */
  expected: number | null;
}

export interface GoalPace {
  year: number;
  goal: number | null;
  /** Every day of the reader's current year, January 1 first. */
  points: GoalPacePoint[];
}

/**
 * This year's Finished Books as a running count by day, with the ideal pace beside it. Finished Books come from
 * `isFinishedBook` and fall in a year by the reader's timezone, the rule behind the reading goal card's count.
 */
export const buildGoalPace = ({ now, timezone, threshold, goal, books }: GoalPaceInput): GoalPace => {
  const today = toDateKey(now, timezone);
  const year = Number(today.slice(0, 4));
  const daysInYear = getDaysInYear(new Date(year, 0, 1));

  const finishedByDate = new Map<string, number>();
  books.forEach((book) => {
    if (!isFinishedBook(book, threshold)) return;

    const date = toDateKey(book.finishedAt, timezone);
    finishedByDate.set(date, (finishedByDate.get(date) ?? 0) + 1);
  });

  let finished = 0;
  const points = Array.from({ length: daysInYear }, (_, index): GoalPacePoint => {
    // Built from the reader's calendar date, so the machine's own timezone can't shift it
    const day = new Date(year, 0, index + 1);
    const date = `${year}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
    const isFuture = date > today;
    finished += isFuture ? 0 : (finishedByDate.get(date) ?? 0);

    return {
      date,
      finished: isFuture ? null : finished,
      expected: goal === null ? null : (goal * getDayOfYear(day)) / daysInYear,
    };
  });

  return { year, goal, points };
};
