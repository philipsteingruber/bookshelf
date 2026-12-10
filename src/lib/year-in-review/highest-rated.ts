import type { Book } from "@/generated/prisma/client";

import { defineStat, statIfPresent } from "./stat-module";
import type { YearInReviewStats } from "./stats";
import { SUMMARY_CARD_FORMAT_SPECS } from "./summary-card-format";

/** The book fields the highest-rated stat reads, on top of what makes a book a Finished Book. */
export type RatedBookFields = Pick<Book, "id" | "title" | "author" | "coverUrl" | "rating">;

/** A Finished Book as the highest-rated stat receives it. */
type RatedCandidate = RatedBookFields & { finishedAt: Date };

/** A rated Finished Book, as shown on the highest-rated slide and the Summary Card. */
export interface RatedBook {
  id: number;
  title: string;
  author: string;
  coverUrl: string | null;
  rating: number;
  finishedAt: Date;
}

export interface HighestRatedStat {
  /** The year's highest rating. */
  rating: number;
  /** Every Finished Book tied at `rating`. */
  books: RatedBook[];
  /**
   * Up to `TOP_RATED_LIMIT` rated Finished Books for the Summary Card: highest rating first, then most
   * recently finished.
   */
  topRated: RatedBook[];
}

/** Enough top-rated books for the Summary Card format with the most covers (the portrait card's two rows). */
export const TOP_RATED_LIMIT = Math.max(...Object.values(SUMMARY_CARD_FORMAT_SPECS).map(({ maxCovers }) => maxCovers));

const byRatingThenMostRecent = (a: RatedBook, b: RatedBook): number =>
  b.rating - a.rating || b.finishedAt.getTime() - a.finishedAt.getTime();

const toRatedBooks = (finishedBooks: RatedCandidate[]): RatedBook[] =>
  finishedBooks.flatMap(({ id, title, author, coverUrl, rating, finishedAt }) =>
    rating == null ? [] : [{ id, title, author, coverUrl, rating, finishedAt }],
  );

/** Builds the highest-rated stat from the year's Finished Books; undefined when none of them is rated. */
export const buildHighestRatedStat = (finishedBooks: RatedCandidate[]): HighestRatedStat | undefined => {
  const ratedBooks = toRatedBooks(finishedBooks).sort(byRatingThenMostRecent);
  if (ratedBooks.length === 0) return undefined;

  const { rating } = ratedBooks[0];
  return {
    rating,
    books: ratedBooks.filter((book) => book.rating === rating),
    topRated: ratedBooks.slice(0, TOP_RATED_LIMIT),
  };
};

export const highestRatedStat = defineStat({
  bookSelect: { title: true, author: true, coverUrl: true, rating: true },
  testDefaults: { title: "A Book", author: "Le Guin", coverUrl: null, rating: null },
  build: ({ finishedBooks }): Pick<YearInReviewStats, "highestRated"> =>
    statIfPresent("highestRated", buildHighestRatedStat(finishedBooks)),
});
