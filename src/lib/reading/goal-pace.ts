import { addDays, format, getDayOfYear, getDaysInYear } from "date-fns";

import type { Book } from "@/generated/prisma/client";

import { getYearInTimezone, isFinishedBook, toDateKey } from "./reading-stats-utils";

export interface GoalPaceInput {
  now: Date;
  timezone: string;
  /** The Reading Threshold a book's page count must meet to be a Finished Book. */
  threshold: number;
  /** The goal for the reader's current year. */
  goal: number;
  /** Callers filter out Private Books before calling. */
  books: Pick<Book, "status" | "finishedAt" | "pageCount">[];
}

export interface GoalPace {
  year: number;
  goal: number;
  /** The reader's current date, YYYY-MM-DD. */
  today: string;
  /** Only the days a book was finished, oldest first, each with the Finished Books so far this year. */
  finishedDays: { date: string; finished: number }[];
}

/**
 * This year's Finished Books as a running count on each day one was finished. Finished Books come from
 * `isFinishedBook` and fall in a year by the reader's timezone, the rule behind the reading goal card's count.
 * `expandGoalPace` turns the result into the chart's daily points.
 */
export const buildGoalPace = ({ now, timezone, threshold, goal, books }: GoalPaceInput): GoalPace => {
  const year = getYearInTimezone(now, timezone);

  const finishedByDate = new Map<string, number>();
  books.forEach((book) => {
    if (!isFinishedBook(book, threshold) || getYearInTimezone(book.finishedAt, timezone) !== year) return;

    const date = toDateKey(book.finishedAt, timezone);
    finishedByDate.set(date, (finishedByDate.get(date) ?? 0) + 1);
  });

  let finished = 0;
  const finishedDays = [...finishedByDate.keys()].sort().map((date) => {
    finished += finishedByDate.get(date) ?? 0;
    return { date, finished };
  });

  return { year, goal, today: toDateKey(now, timezone), finishedDays };
};

export interface GoalPacePoint {
  /** YYYY-MM-DD. */
  date: string;
  /** Finished Books so far this year, up to and including this day; null for days still to come. */
  finished: number | null;
  /** The count a steady pace toward the goal gives by this day: goal × (day of year / days in year). */
  expected: number;
  /** `finished` on the days the chart's line has a point (January 1, finish days, today); null elsewhere. */
  line: number | null;
}

/** Every day of the year as a chart point, January 1 first. */
export const expandGoalPace = ({ year, goal, today, finishedDays }: GoalPace): GoalPacePoint[] => {
  const firstDay = new Date(year, 0, 1);
  const daysInYear = getDaysInYear(firstDay);
  const finishedOn = new Map(finishedDays.map(({ date, finished }) => [date, finished]));

  let finished = 0;
  return Array.from({ length: daysInYear }, (_, index): GoalPacePoint => {
    const day = addDays(firstDay, index);
    const date = format(day, "yyyy-MM-dd");
    finished = finishedOn.get(date) ?? finished;

    const count = date > today ? null : finished;
    const onLine = index === 0 || finishedOn.has(date) || date === today;

    return {
      date,
      finished: count,
      line: onLine ? count : null,
      expected: (goal * getDayOfYear(day)) / daysInYear,
    };
  });
};
