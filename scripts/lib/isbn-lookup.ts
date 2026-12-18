import { extractErrorMessage } from "./calibre-constants";
import { titlesMatch } from "./title-utils";

export interface IsbnMatch {
  isbn: string;
  matchTitle: string;
  source: string;
}

export type MatchConfidence = "exact" | "fuzzy" | "suspicious" | "none";

/** One lookup service. `search` resolves to null for "not found" and throws when the service itself fails. */
export interface Searcher {
  source: string;
  search: (title: string, author: string) => Promise<{ isbn: string; matchTitle: string } | null>;
}

export interface LookupResult {
  match: IsbnMatch | null;
  confidence: MatchConfidence;
  /** One "source: message" entry per service that errored. */
  failures: string[];
  /** How many services were asked. */
  attempted: number;
}

/** Asks each service in order and stops at the first match. A service error is recorded, never read as "not found". */
export async function resolveIsbn(
  book: { title: string; author: string },
  searchers: Searcher[],
): Promise<LookupResult> {
  const failures: string[] = [];
  let attempted = 0;

  for (const { source, search } of searchers) {
    attempted++;
    try {
      const found = await search(book.title, book.author);
      if (found) {
        const confidence = titlesMatch(book.title, found.matchTitle) ? "exact" : "suspicious";
        return { match: { ...found, source }, confidence, failures, attempted };
      }
    } catch (err) {
      failures.push(`${source}: ${extractErrorMessage(err)}`);
    }
  }

  return { match: null, confidence: "none", failures, attempted };
}

/** No match, and every service that was asked errored: the book is unresolved, not "not found". */
export const isLookupFailure = (r: LookupResult): boolean =>
  r.match === null && r.attempted > 0 && r.failures.length === r.attempted;

/** Every book's lookups failed, which points at an outage rather than at the books. */
export const isLookupOutage = (results: LookupResult[]): boolean =>
  results.length > 0 && results.every(isLookupFailure);
