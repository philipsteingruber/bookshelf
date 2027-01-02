import { toGenreNames } from "./genre-allowlist";

/** A book's descriptive fields as Calibre or Audiobookshelf has them. */
export interface SourceDetails {
  title: string;
  // The authors' names joined by " & ", or "Unknown" without any.
  author: string;
  authors: { name: string }[];
  seriesName: string | null;
  seriesIndex: number | null;
  isbn: string | null;
  publishedYear: number | null;
  summary: string | null;
  // Unfiltered: only those on the genre allowlist become Genres.
  tags: string[];
}

/** The same fields of a stored book. */
export interface StoredDetails {
  title: string;
  author: string;
  series: { id: string; name: string } | null;
  seriesIndex: number | null;
  isbn: string | null;
  publishedYear: number | null;
  summary: string | null;
  genres: string[];
}

/** What a sync changes in a book's details; null leaves a field alone. */
export interface DetailsChanges {
  newTitle: string | null;
  newAuthor: string | null;
  newIsbn: string | null;
  newPublishedYear: number | null;
  newSummary: string | null;
  // Wrapped rather than two bare `T | null` fields like the others above,
  // because null is a legitimate source value here (no series) and needs to
  // stay distinguishable from "no change" — see docs/kb/bookshelf.md's
  // 2026-08-26 entry (series/seriesIndex were never refreshed on an
  // already-matched book, only set at CREATE time).
  newSeries: { name: string | null; index: number | null } | null;
}

export function detailsChanges(source: SourceDetails, book: StoredDetails): DetailsChanges {
  const seriesChanged = source.seriesName !== (book.series?.name ?? null) || source.seriesIndex !== book.seriesIndex;
  return {
    newTitle: source.title !== book.title ? source.title : null,
    newAuthor: source.author !== book.author ? source.author : null,
    newIsbn: book.isbn === null ? source.isbn : null,
    newPublishedYear: book.publishedYear === null ? source.publishedYear : null,
    newSummary: source.summary !== book.summary ? source.summary : null,
    newSeries: seriesChanged ? { name: source.seriesName, index: source.seriesIndex } : null,
  };
}

/** The book's complete new set of Genre names, null when it already has exactly these. */
export function changedGenres(tags: string[], current: string[]): string[] | null {
  const newGenres = toGenreNames(tags);
  const currentGenres = new Set(current);
  const changed = newGenres.length !== currentGenres.size || newGenres.some((genre) => !currentGenres.has(genre));
  return changed ? newGenres : null;
}
