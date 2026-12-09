import { creditedAuthorsSelect, type ReviewAuthor, toReviewAuthors } from "./credited-authors";
import { defineStat } from "./stat-module";

/** A Finished Book with its credited authors (from `BookAuthor`, in credited order). */
export interface AuthoredBook {
  authors: ReviewAuthor[];
}

export interface TopAuthorsStat {
  /** Every author tied at the highest Finished Book count, alphabetically. */
  authors: string[];
  bookCount: number;
}

/**
 * The Top Author(s): each credited author of a co-written book counts separately.
 * Absent when no author has more than one Finished Book.
 */
export const buildTopAuthorsStat = (finishedBooks: AuthoredBook[]): TopAuthorsStat | undefined => {
  const countsById = new Map<string, { name: string; count: number }>();
  finishedBooks.forEach(({ authors }) =>
    authors.forEach(({ id, name }) => countsById.set(id, { name, count: (countsById.get(id)?.count ?? 0) + 1 })),
  );

  // A "top author" with a single book is meaningless, so the stat (and its slide) is left out
  const bookCount = Math.max(0, ...Array.from(countsById.values(), ({ count }) => count));
  if (bookCount <= 1) return undefined;

  const authors = Array.from(countsById.values())
    .filter(({ count }) => count === bookCount)
    .map(({ name }) => name)
    .sort((a, b) => a.localeCompare(b));
  return { authors, bookCount };
};

export const topAuthorsStat = defineStat({
  bookSelect: creditedAuthorsSelect,
  build: ({ finishedBooks }): { topAuthors?: TopAuthorsStat } => {
    const topAuthors = buildTopAuthorsStat(finishedBooks.map((book) => ({ authors: toReviewAuthors(book.authors) })));
    return topAuthors ? { topAuthors } : {};
  },
});
