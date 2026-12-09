import { formatInTimeZone } from "date-fns-tz";

import { getYearInTimezone } from "@/lib/reading";

export interface BannerReviewYearInput {
  now: Date;
  timezone: string;
  eligibleYears: number[];
}

const DECEMBER = 12;
const JANUARY = 1;

const getMonthInTimezone = (date: Date, timezone: string): number =>
  parseInt(formatInTimeZone(date, timezone, "M"), 10);

/** The year whose review is in season: the current year in December, the previous one in January. */
const getSeasonalReviewYear = (now: Date, timezone: string): number | null => {
  const month = getMonthInTimezone(now, timezone);
  const year = getYearInTimezone(now, timezone);
  if (month === DECEMBER) return year;
  if (month === JANUARY) return year - 1;
  return null;
};

/**
 * The year the dashboard banner links to, judged in the reader's timezone, or null for no banner
 * (outside December and January, or when that year has no Year in Review).
 */
export const getBannerReviewYear = ({ now, timezone, eligibleYears }: BannerReviewYearInput): number | null => {
  const year = getSeasonalReviewYear(now, timezone);
  return year !== null && eligibleYears.includes(year) ? year : null;
};
