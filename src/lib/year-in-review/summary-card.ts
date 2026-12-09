import type { BooksFinishedStat } from "./books-finished";
import type { TopAuthorsStat } from "./top-authors";
import type { YearInReview } from "./year-in-review";

export interface SummaryCardCover {
  id: number;
  title: string;
  coverUrl: string | null;
}

export interface SummaryCardContent {
  /** The year, labelled "so far" while it is still running. */
  yearLabel: string;
  /** At most two names, then "+N more"; absent when the review has no Top Author. */
  topAuthor?: string;
  /** Absent when the year has no goal. */
  goalResult?: string;
  booksFinished: string;
  pagesRead: string;
  /** Absent when the year has no qualifying reading day. */
  longestStreak?: string;
  /** The top-rated Finished Books as the highest-rated stat caps them, best first; empty when none is rated. */
  covers: SummaryCardCover[];
}

const NAMED_AUTHOR_LIMIT = 2;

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

const formatNumber = (value: number): string => value.toLocaleString("en-US");

/**
 * Derives the Summary Card's text and covers from a Year in Review (no I/O). Every optional field is left out
 * when its stat is absent, so the card drops that row instead of showing an empty value.
 */
export const buildSummaryCard = ({ year, isInProgress, stats }: YearInReview): SummaryCardContent => {
  const goalResult = formatGoalResult(stats.booksFinished, isInProgress);
  const streakDays = stats.longestStreak?.days;
  return {
    yearLabel: isInProgress ? `${year} so far` : `${year}`,
    ...(stats.topAuthors && { topAuthor: formatTopAuthors(stats.topAuthors) }),
    ...(goalResult && { goalResult }),
    booksFinished: formatNumber(stats.booksFinished.count),
    pagesRead: formatNumber(stats.pagesRead.total),
    ...(streakDays != null && { longestStreak: `${formatNumber(streakDays)} ${streakDays === 1 ? "day" : "days"}` }),
    // Already capped and ordered by rating, then most recently finished, by the highest-rated stat
    covers: (stats.highestRated?.topRated ?? []).map(({ id, title, coverUrl }) => ({ id, title, coverUrl })),
  };
};
