import { creditedAuthorsSelect, type ReviewAuthor, toReviewAuthors } from "./credited-authors";
import { defineStat } from "./stat-module";

export interface LengthBook {
  id: number;
  title: string;
  pageCount: number;
  authors: ReviewAuthor[];
}

export interface BookLengthSummary {
  id: number;
  title: string;
  authors: string[];
  pageCount: number;
}

export interface BookLengthStat {
  longest: BookLengthSummary;
  shortest: BookLengthSummary;
}

const toSummary = ({ id, title, pageCount, authors }: LengthBook): BookLengthSummary => ({
  id,
  title,
  pageCount,
  authors: authors.map(({ name }) => name),
});

/** The longest and shortest Finished Book by page count; absent when there are none. */
export const buildBookLengthStat = (finishedBooks: LengthBook[]): BookLengthStat | undefined => {
  const byLengthDescending = [...finishedBooks].sort((a, b) => b.pageCount - a.pageCount);
  const longest = byLengthDescending.at(0);
  const shortest = byLengthDescending.at(-1);
  if (!longest || !shortest) return undefined;
  return { longest: toSummary(longest), shortest: toSummary(shortest) };
};

export const bookLengthStat = defineStat({
  bookSelect: { title: true, ...creditedAuthorsSelect },
  build: ({ finishedBooks }): { bookLength?: BookLengthStat } => {
    const bookLength = buildBookLengthStat(
      finishedBooks.map(({ id, title, pageCount, authors }) => ({
        id,
        title,
        pageCount,
        authors: toReviewAuthors(authors),
      })),
    );
    return bookLength ? { bookLength } : {};
  },
});
