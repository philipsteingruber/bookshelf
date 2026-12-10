// The canonical genre allowlist: the only Calibre tags the sync turns into
// Genres (GLOSSARY "Genre").
//
// Source: CANONICAL_TAGS minus "Uncategorized" in scripts/shared/tag_taxonomy.py
// in the homelab repo, snapshot at commit c9a7513 (2026-12-03). Update this list
// whenever the homelab taxonomy changes (docs/agents/calibre-sync.md).
export const CANONICAL_GENRES: readonly string[] = [
  "Adventure",
  "Anthologies",
  "Classics",
  "Crime",
  "Dystopian",
  "Erotica",
  "Fantasy",
  "Historical",
  "Horror",
  "Humour",
  "Literary Fiction",
  "LitRPG",
  "Mystery",
  "Nonfiction",
  "Romance",
  "Science Fiction",
  "Thriller",
  "Warhammer 40K",
  "Warhammer: Age of Sigmar",
  "Young Adult",
];

/**
 * The Genre names for a book's Calibre tags: tags on the allowlist, matched
 * case-insensitively and returned in their canonical spelling, each at most
 * once. Every other tag is ignored.
 */
export function toGenreNames(tags: string[]): string[] {
  const lowered = new Set(tags.map((tag) => tag.toLowerCase()));
  return CANONICAL_GENRES.filter((genre) => lowered.has(genre.toLowerCase()));
}
