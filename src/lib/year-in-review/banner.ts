import { formatInTimeZone } from "date-fns-tz";

import { getYearInTimezone } from "@/lib/reading/reading-stats-utils";

export interface BannerReviewYearInput {
  now: Date;
  timezone: string;
  eligibleYears: number[];
}

const DECEMBER = 12;
const JANUARY = 1;

const getSeasonalReviewYear = (now: Date, timezone: string): number | null => {
  const year = getYearInTimezone(now, timezone);
  const month = parseInt(formatInTimeZone(now, timezone, "M"), 10);
  if (month === DECEMBER) return year;
  if (month === JANUARY) return year - 1;
  return null;
};

/**
 * The year the dashboard banner points to: the current year in December, the previous year in January
 * (both in the reader's timezone), and only when that year is eligible. Null means no banner.
 */
export const getBannerReviewYear = ({ now, timezone, eligibleYears }: BannerReviewYearInput): number | null => {
  const year = getSeasonalReviewYear(now, timezone);
  return year != null && eligibleYears.includes(year) ? year : null;
};
