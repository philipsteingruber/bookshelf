import { formatInTimeZone } from "date-fns-tz";

import { getYearInTimezone } from "@/lib/reading";

export interface SeasonalReviewYearInput {
  now: Date;
  timezone: string;
}

const DECEMBER = 12;
const JANUARY = 1;

const getMonthInTimezone = (date: Date, timezone: string): number =>
  parseInt(formatInTimeZone(date, timezone, "M"), 10);

/**
 * The year whose review is in season, judged in the reader's timezone: the current year in December,
 * the previous one in January, and null (no banner) in any other month.
 */
export const getSeasonalReviewYear = ({ now, timezone }: SeasonalReviewYearInput): number | null => {
  const month = getMonthInTimezone(now, timezone);
  const year = getYearInTimezone(now, timezone);
  if (month === DECEMBER) return year;
  if (month === JANUARY) return year - 1;
  return null;
};
