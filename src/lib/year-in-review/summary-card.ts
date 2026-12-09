import type { BooksFinishedStat, LongestStreakStat, TopAuthorsStat, YearInReview } from "./year-in-review";

export interface SummaryCardCover {
  id: number;
  title: string;
  coverUrl: string | null;
}

export interface SummaryCardContent {
  /** The year, labelled "so far" while it is still running. */
  yearLabel: string;
  booksFinished: string;
  /** Absent when the year has no goal. */
  goalResult?: string;
  /** Absent when the review has no pages read. */
  pagesRead?: string;
  /** At most two names, then "+N more"; absent when no author has more than one Finished Book. */
  topAuthor?: string;
  /** Absent when the year has no qualifying reading day. */
  longestStreak?: string;
  /** The top five rated Finished Books, best first; empty when no Finished Book is rated. */
  covers: SummaryCardCover[];
}

const NAMED_AUTHOR_LIMIT = 2;

const formatNumber = (value: number): string => value.toLocaleString("en-US");

const formatTopAuthors = ({ authors }: TopAuthorsStat): string => {
  const named = authors.slice(0, NAMED_AUTHOR_LIMIT).join(", ");
  const remaining = authors.length - NAMED_AUTHOR_LIMIT;
  return remaining > 0 ? `${named} +${remaining} more` : named;
};

const formatGoalResult = ({ count, goal }: BooksFinishedStat, isInProgress: boolean): string | undefined => {
  if (!goal) return undefined;
  const outcome = goal.met ? "Goal reached" : isInProgress ? "Goal in progress" : "Goal missed";
  return `${outcome}: ${count} of ${goal.target}`;
};

const formatStreak = ({ days }: LongestStreakStat): string => `${formatNumber(days)} ${days === 1 ? "day" : "days"}`;

/**
 * Derives the Summary Card's text and covers from a Year in Review (no I/O). Every optional field is left out
 * when its stat is absent, so the card drops that row instead of showing an empty value.
 */
export const buildSummaryCard = ({ year, isInProgress, stats }: YearInReview): SummaryCardContent => {
  const goalResult = formatGoalResult(stats.booksFinished, isInProgress);
  return {
    yearLabel: isInProgress ? `${year} so far` : `${year}`,
    booksFinished: formatNumber(stats.booksFinished.count),
    ...(goalResult && { goalResult }),
    ...(stats.pagesRead && { pagesRead: formatNumber(stats.pagesRead.total) }),
    ...(stats.topAuthors && { topAuthor: formatTopAuthors(stats.topAuthors) }),
    ...(stats.longestStreak && { longestStreak: formatStreak(stats.longestStreak) }),
    covers: (stats.highestRated?.topFive ?? []).map(({ id, title, coverUrl }) => ({ id, title, coverUrl })),
  };
};
