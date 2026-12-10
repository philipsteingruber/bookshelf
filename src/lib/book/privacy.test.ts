import { describe, expect, it } from "vitest";

import type { BookWhereInput } from "@/generated/prisma/models/Book";

import {
  getEffectivePrivacy,
  isBookPrivate,
  isPrivateBookWhere,
  notPrivateBookWhere,
  type PrivacyInput,
  withEffectivePrivacy,
} from "./privacy";

/**
 * Evaluates the subset of Prisma's BookWhereInput the privacy fragments use
 * (OR, NOT, privacyMode equality, genres.some.isPrivate) against an in-memory
 * book, so the filters can be checked against the predicate. Throws on any
 * other key so a fragment using unsupported syntax fails loudly.
 */
const matchesWhere = (where: BookWhereInput, book: PrivacyInput): boolean =>
  Object.entries(where).every(([key, value]) => {
    switch (key) {
      case "OR":
        return (value as BookWhereInput[]).some((clause) => matchesWhere(clause, book));
      case "NOT":
        return !matchesWhere(value as BookWhereInput, book);
      case "privacyMode":
        return book.privacyMode === value;
      case "genres": {
        const { some } = value as { some: { isPrivate: boolean } };
        return book.genres.some((genre) => genre.isPrivate === some.isPrivate);
      }
      default:
        throw new Error(`matchesWhere does not support "${key}"`);
    }
  });

const PRIVACY_MATRIX: { label: string; book: PrivacyInput }[] = [
  { label: "an Automatic book without Genres", book: { privacyMode: "AUTOMATIC", genres: [] } },
  {
    label: "an Automatic book with a non-private Genre",
    book: { privacyMode: "AUTOMATIC", genres: [{ name: "Fantasy", isPrivate: false }] },
  },
  {
    label: "an Automatic book with a Private Genre",
    book: { privacyMode: "AUTOMATIC", genres: [{ name: "Erotica", isPrivate: true }] },
  },
  { label: "a book marked Private without Genres", book: { privacyMode: "PRIVATE", genres: [] } },
  {
    label: "a book marked Public with a Private Genre",
    book: { privacyMode: "PUBLIC", genres: [{ name: "Erotica", isPrivate: true }] },
  },
];

describe("getEffectivePrivacy", () => {
  it("treats an Automatic book without Genres as public", () => {
    expect(getEffectivePrivacy({ privacyMode: "AUTOMATIC", genres: [] }).isPrivate).toBe(false);
  });

  it("treats an Automatic book whose Genres are all non-private as public", () => {
    const book = { privacyMode: "AUTOMATIC" as const, genres: [{ name: "Fantasy", isPrivate: false }] };

    expect(getEffectivePrivacy(book).isPrivate).toBe(false);
  });

  it("treats an Automatic book with a Private Genre as private", () => {
    const book = {
      privacyMode: "AUTOMATIC" as const,
      genres: [
        { name: "Fantasy", isPrivate: false },
        { name: "Erotica", isPrivate: true },
      ],
    };

    expect(getEffectivePrivacy(book).isPrivate).toBe(true);
  });

  it("treats a book marked Private as private without a Private Genre", () => {
    const book = { privacyMode: "PRIVATE" as const, genres: [{ name: "Fantasy", isPrivate: false }] };

    expect(getEffectivePrivacy(book).isPrivate).toBe(true);
  });

  it("treats a book marked Public as public despite a Private Genre", () => {
    const book = { privacyMode: "PUBLIC" as const, genres: [{ name: "Erotica", isPrivate: true }] };

    expect(getEffectivePrivacy(book).isPrivate).toBe(false);
  });

  it("reports the Private Genre that made an Automatic book private", () => {
    const book = {
      privacyMode: "AUTOMATIC" as const,
      genres: [
        { name: "Fantasy", isPrivate: false },
        { name: "Erotica", isPrivate: true },
      ],
    };

    expect(getEffectivePrivacy(book).privateGenre).toBe("Erotica");
  });

  it("reports the alphabetically first Private Genre when an Automatic book has several", () => {
    const book = {
      privacyMode: "AUTOMATIC" as const,
      genres: [
        { name: "Romance", isPrivate: true },
        { name: "Erotica", isPrivate: true },
      ],
    };

    expect(getEffectivePrivacy(book).privateGenre).toBe("Erotica");
  });

  it("reports no responsible Genre for a book marked Private", () => {
    const book = { privacyMode: "PRIVATE" as const, genres: [{ name: "Erotica", isPrivate: true }] };

    expect(getEffectivePrivacy(book).privateGenre).toBeNull();
  });
});

describe("isPrivateBookWhere", () => {
  it.each(PRIVACY_MATRIX)("matches $label exactly when the predicate calls it private", ({ book }) => {
    expect(matchesWhere(isPrivateBookWhere, book)).toBe(isBookPrivate(book));
  });
});

describe("notPrivateBookWhere", () => {
  it.each(PRIVACY_MATRIX)("matches $label exactly when the predicate calls it public", ({ book }) => {
    expect(matchesWhere(notPrivateBookWhere, book)).toBe(!isBookPrivate(book));
  });
});

describe("withEffectivePrivacy", () => {
  it("attaches the book's effective privacy", () => {
    const book = { id: 7, privacyMode: "AUTOMATIC" as const, genres: [{ name: "Erotica", isPrivate: true }] };

    expect(withEffectivePrivacy(book).privacy).toEqual({ isPrivate: true, privateGenre: "Erotica" });
  });
});
