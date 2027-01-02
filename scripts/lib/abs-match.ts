import { buildCompositeKey, stripSubtitle, volumeNumber } from "./normalizer";

/** What an Audiobookshelf item and a Bookshelf book are compared by. */
export interface MatchableBook {
  absItemId: string | null;
  title: string;
  author: string;
  isbn: string | null;
}

// Without the series: Audiobookshelf's often differs, or is missing.
const titleKey = ({ title, author }: MatchableBook): string => buildCompositeKey(title, author, null, null);
const mainTitleKey = ({ title, author }: MatchableBook): string =>
  buildCompositeKey(stripSubtitle(title), author, null, null);

function areDifferentVolumes(a: MatchableBook, b: MatchableBook): boolean {
  const [volumeA, volumeB] = [volumeNumber(a.title), volumeNumber(b.title)];
  return volumeA !== null && volumeB !== null && volumeA !== volumeB;
}

/**
 * Finds the Bookshelf book of an Audiobookshelf item: by the stored item id, then ISBN, then title and author.
 *
 * Sources often disagree on the subtitle, so the titles are last compared without it. That can also fit another book
 * of a series, so it counts only for a single book that isn't linked to an item yet and isn't another volume.
 */
export function createAbsMatcher<T extends MatchableBook>(books: T[]): (item: MatchableBook) => T | undefined {
  const byItemId = new Map<string, T>();
  const byIsbn = new Map<string, T>();
  const byTitle = new Map<string, T>();
  const unlinkedByMainTitle = new Map<string, T[]>();
  for (const book of books) {
    if (book.isbn) byIsbn.set(book.isbn, book);
    byTitle.set(titleKey(book), book);
    if (book.absItemId !== null) {
      byItemId.set(book.absItemId, book);
    } else {
      const key = mainTitleKey(book);
      unlinkedByMainTitle.set(key, [...(unlinkedByMainTitle.get(key) ?? []), book]);
    }
  }

  return (item) => {
    const exact =
      (item.absItemId !== null ? byItemId.get(item.absItemId) : undefined) ??
      (item.isbn ? byIsbn.get(item.isbn) : undefined) ??
      byTitle.get(titleKey(item));
    if (exact) return exact;

    const candidates = (unlinkedByMainTitle.get(mainTitleKey(item)) ?? []).filter((b) => !areDifferentVolumes(b, item));
    return candidates.length === 1 ? candidates[0] : undefined;
  };
}
