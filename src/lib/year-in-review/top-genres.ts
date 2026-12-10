import { PRIVACY_GENRES_INCLUDE, type PrivacyGenre } from "@/lib/book/privacy";

import { defineStat, statIfPresent } from "./stat-module";
import type { YearInReviewStats } from "./stats";

/** A Finished Book with its Genres. */
export interface GenredBook {
  genres: PrivacyGenre[];
}

/** The most Top Genres shown, so the slide stays readable on a phone. */
export const MAX_TOP_GENRES = 3;

export interface TopGenre {
  name: string;
  bookCount: number;
}

export interface TopGenresStat {
  genres: TopGenre[];
}

/**
 * The Top Genres: the Genres with the most Finished Books, by count then name, at most `MAX_TOP_GENRES`.
 * Private Genres are never counted, even on a book the reader marked public. Absent when no Finished Book
 * has a Genre that isn't private.
 */
export const buildTopGenresStat = (finishedBooks: GenredBook[]): TopGenresStat | undefined => {
  const countsByName = new Map<string, number>();
  finishedBooks.forEach(({ genres }) =>
    genres
      .filter(({ isPrivate }) => !isPrivate)
      .forEach(({ name }) => countsByName.set(name, (countsByName.get(name) ?? 0) + 1)),
  );
  if (countsByName.size === 0) return undefined;

  const genres = Array.from(countsByName, ([name, bookCount]) => ({ name, bookCount }))
    .sort((a, b) => b.bookCount - a.bookCount || a.name.localeCompare(b.name))
    .slice(0, MAX_TOP_GENRES);
  return { genres };
};

export const topGenresStat = defineStat({
  // The same Genre fragment the privacy rule loads (reviewPrivacySelect), so the shallow select merge agrees
  bookSelect: PRIVACY_GENRES_INCLUDE,
  testDefaults: { genres: [] },
  build: ({ finishedBooks }): Pick<YearInReviewStats, "topGenres"> =>
    statIfPresent("topGenres", buildTopGenresStat(finishedBooks)),
});
