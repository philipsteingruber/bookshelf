import { buildCompositeKey, normalizeTitle, titleParts } from "./normalizer";

/** What books from different sources are compared by. A source without one of the optional fields leaves it out. */
export interface MatchableBook {
  title: string;
  author: string;
  isbn: string | null;
  absItemId?: string | null;
  // The series name: a stored book has it in `series`, a source's book in `seriesName`.
  series?: { name: string } | null;
  seriesName?: string | null;
  seriesIndex?: number | null;
}

/**
 * The book found, and whether by its id, ISBN or full title. "ambiguous" when several fit equally well: choosing one
 * could overwrite the wrong book, and treating it as new could duplicate one.
 */
export type BookMatch<T> = { book: T; isExact: boolean } | "ambiguous" | null;

// Without the series, which sources often disagree on or leave out.
const titleKey = ({ title, author }: MatchableBook): string => buildCompositeKey(title, author, null, null);
const mainTitleKey = ({ title, author }: MatchableBook): string =>
  buildCompositeKey(titleParts(title).parts[0]!, author, null, null);

// Two numbers in one series are two books, however alike their titles are.
function haveDifferentSeriesNumbers(a: MatchableBook, b: MatchableBook): boolean {
  const [seriesA, seriesB] = [a.seriesName ?? a.series?.name, b.seriesName ?? b.series?.name];
  if (!seriesA || !seriesB || normalizeTitle(seriesA) !== normalizeTitle(seriesB)) return false;
  const [indexA, indexB] = [a.seriesIndex ?? null, b.seriesIndex ?? null];
  return indexA !== null && indexB !== null && indexA !== indexB;
}

// Whether the titles differ only in a subtitle that one of them leaves out, or in how the volume is written. A title
// without a volume is the first one.
function differOnlyInSubtitle(a: MatchableBook, b: MatchableBook): boolean {
  const [titleA, titleB] = [titleParts(a.title), titleParts(b.title)];
  if ((titleA.volume ?? 1) !== (titleB.volume ?? 1)) return false;
  const shared = Math.min(titleA.parts.length, titleB.parts.length);
  return titleA.parts.slice(0, shared).every((part, i) => part === titleB.parts[i]);
}

function groupBy<T>(books: T[], keyOf: (book: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const book of books) {
    const group = groups.get(keyOf(book));
    if (group) group.push(book);
    else groups.set(keyOf(book), [book]);
  }
  return groups;
}

/**
 * Finds which of the books a source's book is: by Audiobookshelf item, then ISBN, then title and author. Last it
 * compares the titles without a subtitle that only one side has.
 */
export function createBookMatcher<T extends MatchableBook>(books: T[]): (item: MatchableBook) => BookMatch<T> {
  const byItemId = new Map(books.flatMap((b) => (b.absItemId ? [[b.absItemId, b] as const] : [])));
  const byIsbn = new Map(books.flatMap((b) => (b.isbn ? [[b.isbn, b] as const] : [])));
  const byTitle = groupBy(books, titleKey);
  const byMainTitle = groupBy(books, mainTitleKey);

  return (item) => {
    const identified =
      (item.absItemId ? byItemId.get(item.absItemId) : undefined) ?? (item.isbn ? byIsbn.get(item.isbn) : undefined);
    if (identified) return { book: identified, isExact: true };

    const sameTitle = (byTitle.get(titleKey(item)) ?? []).filter((b) => !haveDifferentSeriesNumbers(b, item));
    const candidates =
      sameTitle.length > 0
        ? sameTitle
        : (byMainTitle.get(mainTitleKey(item)) ?? []).filter(
            (b) => !haveDifferentSeriesNumbers(b, item) && differOnlyInSubtitle(b, item),
          );
    if (candidates.length > 1) return "ambiguous";
    return candidates.length === 1 ? { book: candidates[0]!, isExact: sameTitle.length > 0 } : null;
  };
}
