export interface ReviewAuthor {
  id: string;
  name: string;
}

/**
 * A book's credited authors from `BookAuthor` (not the `author` display string), in credited order.
 * Every stat that reads authors selects this same fragment, so the merged book select stays consistent.
 */
export const creditedAuthorsSelect = {
  authors: { orderBy: { order: "asc" }, select: { author: { select: { id: true, name: true } } } },
} as const;

/** Flattens the `BookAuthor` rows that `creditedAuthorsSelect` loads into the credited authors. */
export const toReviewAuthors = (bookAuthors: { author: ReviewAuthor }[]): ReviewAuthor[] =>
  bookAuthors.map(({ author }) => author);
