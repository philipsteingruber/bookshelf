export interface ReviewAuthor {
  id: string;
  name: string;
}

/**
 * A book's credited authors from `BookAuthor` (not the `author` display string), in credited order.
 * Every stat that reads authors selects this same fragment, so the merged book select stays consistent;
 * the loader flattens the rows with `toReviewAuthors`, so stats receive `ReviewAuthor[]`.
 */
export const creditedAuthorsSelect = {
  authors: { orderBy: { order: "asc" }, select: { author: { select: { id: true, name: true } } } },
} as const;

/** Test-only defaults for `creditedAuthorsSelect`, shared by every stat that selects it. */
export const creditedAuthorsTestDefaults: { authors: ReviewAuthor[] } = {
  authors: [{ id: "author-1", name: "Le Guin" }],
};

/** Flattens the `BookAuthor` rows that `creditedAuthorsSelect` loads into the credited authors. */
export const toReviewAuthors = (bookAuthors: { author: ReviewAuthor }[]): ReviewAuthor[] =>
  bookAuthors.map(({ author }) => author);
