import { formatInTimeZone } from "date-fns-tz";

import { getYearInTimezone } from "@/lib/reading";

export interface SeasonalReviewYearInput {
  now: Date;
  timezone: string;
}

const DECEMBER = 12;
const JANUARY = 1;
/** The last day of January on which the previous year's review is still in season. */
const LAST_JANUARY_SEASON_DAY = 15;

const getDatePartInTimezone = (date: Date, timezone: string, pattern: "M" | "d"): number =>
  parseInt(formatInTimeZone(date, timezone, pattern), 10);

/**
 * The year whose review is in season, judged in the reader's timezone: the current year from 1 December,
 * the previous one until 15 January, and null (no banner) the rest of the year.
 */
export const getSeasonalReviewYear = ({ now, timezone }: SeasonalReviewYearInput): number | null => {
  const month = getDatePartInTimezone(now, timezone, "M");
  const year = getYearInTimezone(now, timezone);
  if (month === DECEMBER) return year;
  if (month === JANUARY && getDatePartInTimezone(now, timezone, "d") <= LAST_JANUARY_SEASON_DAY) return year - 1;
  return null;
};
