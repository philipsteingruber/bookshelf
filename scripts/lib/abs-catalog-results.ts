import type { AbsCatalogBook } from "./abs-catalog-reader";
import { createAbsMatcher } from "./abs-match";
import { buildCompositeKey } from "./normalizer";
import { changedGenres, detailsChanges, type DetailsChanges, type StoredDetails } from "./sync-details";

export interface BookshelfCatalogBook extends StoredDetails {
  id: number;
  calibreId: number | null;
  absItemId: string | null;
  pageCount: number | null;
}

export interface CatalogCreate {
  item: AbsCatalogBook;
  // The item whose ebook gives the page count, null when the book has no ebook.
  ebookItemId: string | null;
}

export interface CatalogLink {
  bookshelfBook: { id: number; title: string };
  newAbsItemId: string;
}

export interface CatalogMetadataUpdate extends DetailsChanges {
  bookshelfBook: BookshelfCatalogBook;
  authorNames: string[];
}

export interface CatalogResults {
  toCreate: CatalogCreate[];
  links: CatalogLink[];
  metadataUpdates: CatalogMetadataUpdate[];
  genreUpdates: { bookshelfBook: BookshelfCatalogBook; newGenres: string[] }[];
  // Books whose Audiobookshelf item no longer exists. They are only reported.
  gone: BookshelfCatalogBook[];
  // Books the reading stats leave out until the reader fills in a page count.
  withoutPageCount: BookshelfCatalogBook[];
}

/** What brings Bookshelf's books in line with Audiobookshelf's: which to create, link and update. */
export function computeCatalogResults(items: AbsCatalogBook[], books: BookshelfCatalogBook[]): CatalogResults {
  const findBook = createAbsMatcher(books);

  // A book can have two items, one with its audiobook and one with its ebook. The first one here gives the details.
  const preferred = [...items].sort((a, b) => Number(b.hasAudiobook) - Number(a.hasAudiobook) || a.addedAt - b.addedAt);
  const itemByBook = new Map<BookshelfCatalogBook, AbsCatalogBook>();
  const newBooks = new Map<string, CatalogCreate>();
  for (const item of preferred) {
    const book = findBook(item);
    if (book) {
      if (!itemByBook.has(book)) itemByBook.set(book, item);
      continue;
    }
    const key = buildCompositeKey(item.title, item.author, null, null);
    const create = newBooks.get(key) ?? { item, ebookItemId: null };
    if (item.hasEbook) create.ebookItemId ??= item.absItemId;
    newBooks.set(key, create);
  }

  const results: CatalogResults = {
    toCreate: [...newBooks.values()],
    links: [],
    metadataUpdates: [],
    genreUpdates: [],
    gone: books.filter((b) => b.absItemId !== null && !itemByBook.has(b)),
    withoutPageCount: [],
  };

  for (const [bookshelfBook, item] of itemByBook) {
    if (bookshelfBook.absItemId !== item.absItemId) {
      results.links.push({ bookshelfBook, newAbsItemId: item.absItemId });
    }
    // Calibre looks after its own books. Updating them here too would undo its changes every run, and the reverse.
    if (bookshelfBook.calibreId !== null) continue;

    if (bookshelfBook.pageCount === null) results.withoutPageCount.push(bookshelfBook);

    const changes = detailsChanges(withStoredValues(item, bookshelfBook), bookshelfBook);
    if (Object.values(changes).some((change) => change !== null)) {
      results.metadataUpdates.push({ bookshelfBook, authorNames: item.authors.map((a) => a.name), ...changes });
    }
    const newGenres = changedGenres(item.tags, bookshelfBook.genres);
    if (newGenres !== null && newGenres.length > 0) results.genreUpdates.push({ bookshelfBook, newGenres });
  }
  return results;
}

// Fills the item's empty author and series from the book, so that they don't clear what Bookshelf has.
function withStoredValues(item: AbsCatalogBook, book: BookshelfCatalogBook): AbsCatalogBook {
  const storedSeries = book.series?.name ?? null;
  const seriesName = item.seriesName ?? storedSeries;
  return {
    ...item,
    author: item.authors.length > 0 ? item.author : book.author,
    seriesName,
    seriesIndex: item.seriesIndex ?? (seriesName === storedSeries ? book.seriesIndex : null),
  };
}
