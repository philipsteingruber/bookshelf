import type { PrivacyMode } from "@/generated/prisma/enums";
import type { BookWhereInput } from "@/generated/prisma/models/Book";

/**
 * The privacy rule for books (ADR 0003, GLOSSARY "Private Book"). Every in-app
 * privacy decision goes through this module: the predicate for books already in
 * memory, the Prisma fragments for queries. Both are built from the two modes
 * below, so the query and the predicate can't drift apart.
 *
 * A book is private when it is marked Private, or when it is Automatic and has
 * at least one Private Genre. A book marked Public is never private.
 */
const MANUALLY_PRIVATE_MODE = "PRIVATE" satisfies PrivacyMode;
const GENRE_DERIVED_MODE = "AUTOMATIC" satisfies PrivacyMode;

export type PrivacyGenre = { name: string; isPrivate: boolean };

export type PrivacyInput = { privacyMode: PrivacyMode; genres: PrivacyGenre[] };

/**
 * A book's effective privacy. `privateGenre` names the Private Genre that made
 * an Automatic book private (the alphabetically first, if several); it is null
 * whenever the book's privacy did not come from its Genres.
 */
export type EffectivePrivacy = { isPrivate: boolean; privateGenre: string | null };

export const getEffectivePrivacy = (book: PrivacyInput): EffectivePrivacy => {
  if (book.privacyMode === MANUALLY_PRIVATE_MODE) {
    return { isPrivate: true, privateGenre: null };
  }
  if (book.privacyMode !== GENRE_DERIVED_MODE) {
    return { isPrivate: false, privateGenre: null };
  }

  const privateGenre =
    book.genres
      .filter((genre) => genre.isPrivate)
      .map((genre) => genre.name)
      .sort((a, b) => a.localeCompare(b))[0] ?? null;

  return { isPrivate: privateGenre !== null, privateGenre };
};

export const isBookPrivate = (book: PrivacyInput): boolean => getEffectivePrivacy(book).isPrivate;

/** Prisma `where` fragment matching Private Books. Combine with other conditions via `AND`. */
export const isPrivateBookWhere = {
  OR: [
    { privacyMode: MANUALLY_PRIVATE_MODE },
    { privacyMode: GENRE_DERIVED_MODE, genres: { some: { isPrivate: true } } },
  ],
} satisfies BookWhereInput;

/** Prisma `where` fragment matching books that are not private. Combine with other conditions via `AND`. */
export const notPrivateBookWhere = { NOT: isPrivateBookWhere } satisfies BookWhereInput;

/** Prisma `include` fragment that loads what `getEffectivePrivacy` needs besides the scalar `privacyMode`. */
export const PRIVACY_GENRES_INCLUDE = {
  genres: { select: { name: true, isPrivate: true } },
} as const;

/**
 * Prisma `select` fragment with every field `getEffectivePrivacy` reads. Spread it into a
 * book `select`; use `PRIVACY_GENRES_INCLUDE` when the query `include`s instead, since that
 * loads the scalar `privacyMode` already.
 */
export const PRIVACY_SELECT = { privacyMode: true, ...PRIVACY_GENRES_INCLUDE } as const;

/** Adds the book's effective privacy to a book loaded with `PRIVACY_GENRES_INCLUDE` or `PRIVACY_SELECT`. */
export const withEffectivePrivacy = <T extends PrivacyInput>(book: T): T & { privacy: EffectivePrivacy } => ({
  ...book,
  privacy: getEffectivePrivacy(book),
});
