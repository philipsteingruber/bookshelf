import type { BooksFinishedStat } from "./books-finished";
import { truncateNames } from "./named-list";
import type { SummaryCardFormat } from "./summary-card-format";
import type { TopAuthorsStat } from "./top-authors";
import type { TopGenresStat } from "./top-genres";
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
  /** Portrait only: the Top Genres in rank order; absent when the review has none. */
  topGenres?: string;
  /** Portrait only: the Completed Series; absent when the reader completed none in the year. */
  seriesCompleted?: string;
}

/** How many names a list line shows before cutting the rest to "+N more", so the layout never breaks. */
const NAMED_LIMIT = 2;

const formatNamedList = (names: string[]): string => {
  const { named, more } = truncateNames(names, NAMED_LIMIT);
  return more ? `${named.join(", ")} ${more}` : named.join(", ");
};

const formatTopAuthors = ({ authors }: TopAuthorsStat): string => formatNamedList(authors);

const formatGoalResult = ({ count, goal }: BooksFinishedStat, isInProgress: boolean): string | undefined => {
  if (!goal) return undefined;
  const outcome = goal.met ? "Goal reached" : isInProgress ? "Goal in progress" : "Goal missed";
  return `${outcome}: ${count} of ${goal.target}`;
};

const formatNumber = (value: number): string => value.toLocaleString("en-US");

// Named in full: the stat already caps them at MAX_TOP_GENRES, and short genre names fit the portrait tile
const formatTopGenres = ({ genres }: TopGenresStat): string => genres.map(({ name }) => name).join(", ");

/** The lines only the portrait card has room for, each left out when its stat is absent. */
const buildPortraitLines = ({ stats }: YearInReview): Pick<SummaryCardContent, "topGenres" | "seriesCompleted"> => {
  const completed = stats.series?.completed ?? [];
  return {
    ...(stats.topGenres && { topGenres: formatTopGenres(stats.topGenres) }),
    ...(completed.length > 0 && { seriesCompleted: formatNamedList(completed) }),
  };
};

/**
 * Derives the Summary Card's text and covers from a Year in Review (no I/O). Every optional field is left out
 * when its stat is absent, so the card drops that row instead of showing an empty value. The portrait format
 * adds the Top Genres and Completed Series lines; the square format never has them.
 */
export const buildSummaryCard = (review: YearInReview, format: SummaryCardFormat = "square"): SummaryCardContent => {
  const { year, isInProgress, stats } = review;
  const goalResult = formatGoalResult(stats.booksFinished, isInProgress);
  const streakDays = stats.longestStreak?.days;
  return {
    ...(format === "portrait" && buildPortraitLines(review)),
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
