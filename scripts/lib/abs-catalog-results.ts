import type { AbsCatalogBook } from "./abs-catalog-reader";
import { createBookMatcher } from "./book-match";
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

export interface CatalogProblem {
  item: AbsCatalogBook;
  reason: string;
}

export interface CatalogResults {
  toCreate: CatalogCreate[];
  links: CatalogLink[];
  metadataUpdates: CatalogMetadataUpdate[];
  genreUpdates: { bookshelfBook: BookshelfCatalogBook; newGenres: string[] }[];
  // What the sync leaves alone until the reader corrects it in Audiobookshelf: a whole item, or its series.
  problems: CatalogProblem[];
  // Books whose Audiobookshelf item no longer exists. They are only reported.
  gone: BookshelfCatalogBook[];
  // Books the reading stats leave out until the reader fills in a page count.
  withoutPageCount: BookshelfCatalogBook[];
}

/** What brings Bookshelf's books in line with Audiobookshelf's: which to create, link and update. */
export function computeCatalogResults(items: AbsCatalogBook[], books: BookshelfCatalogBook[]): CatalogResults {
  const { itemByBook, newBooks, problems } = assignItems(items, books);
  const results: CatalogResults = {
    toCreate: [],
    links: [],
    metadataUpdates: [],
    genreUpdates: [],
    problems,
    gone: books.filter((b) => b.absItemId !== null && !itemByBook.has(b)),
    withoutPageCount: [],
  };

  const updates: { bookshelfBook: BookshelfCatalogBook; authorNames: string[]; changes: DetailsChanges }[] = [];
  for (const [bookshelfBook, item] of itemByBook) {
    if (bookshelfBook.absItemId !== item.absItemId) {
      results.links.push({ bookshelfBook, newAbsItemId: item.absItemId });
    }
    // Calibre looks after its own books. Updating them here too would undo its changes every run, and the reverse.
    if (bookshelfBook.calibreId !== null) continue;

    if (bookshelfBook.pageCount === null) results.withoutPageCount.push(bookshelfBook);

    const changes = detailsChanges(withStoredValues(item, bookshelfBook), bookshelfBook);
    updates.push({ bookshelfBook, authorNames: item.authors.map((a) => a.name), changes });

    const newGenres = changedGenres(item.tags, bookshelfBook.genres);
    if (newGenres !== null && newGenres.length > 0) results.genreUpdates.push({ bookshelfBook, newGenres });
  }

  // A number in a series belongs to one book, and writing it to a second one would fail in every run. Books that
  // change series give up their number first.
  const moving = new Set(updates.filter((u) => u.changes.newSeries !== null).map((u) => u.bookshelfBook));
  const claimNumber = seriesNumberClaims(books.filter((b) => !moving.has(b)));
  for (const { bookshelfBook, authorNames, changes } of updates) {
    const { newSeries } = changes;
    const reason = newSeries && claimNumber(newSeries.name, newSeries.index, bookshelfBook.title);
    if (reason) problems.push({ item: itemByBook.get(bookshelfBook)!, reason });
    const allowed = reason ? { ...changes, newSeries: null } : changes;
    if (Object.values(allowed).some((change) => change !== null)) {
      results.metadataUpdates.push({ bookshelfBook, authorNames, ...allowed });
    }
  }
  for (const create of newBooks) {
    const { title, seriesName, seriesIndex } = create.item;
    const reason = claimNumber(seriesName, seriesIndex, title);
    if (reason) problems.push({ item: create.item, reason });
    else results.toCreate.push(create);
  }
  return results;
}

interface Assignments {
  // The item each stored book follows.
  itemByBook: Map<BookshelfCatalogBook, AbsCatalogBook>;
  newBooks: CatalogCreate[];
  problems: CatalogProblem[];
}

// Decides which book each item is. A book can have two items, one with its audiobook and one with its ebook. It follows
// the one with the audiobook, then the oldest.
function assignItems(items: AbsCatalogBook[], books: BookshelfCatalogBook[]): Assignments {
  const preferred = [...items].sort((a, b) => Number(b.hasAudiobook) - Number(a.hasAudiobook) || a.addedAt - b.addedAt);
  const findBook = createBookMatcher(books);
  const exact: Assignments["itemByBook"] = new Map();
  const inexact: { item: AbsCatalogBook; book: BookshelfCatalogBook }[] = [];
  const unmatched: AbsCatalogBook[] = [];
  const problems: CatalogProblem[] = [];
  for (const item of preferred) {
    const match = findBook(item);
    if (match === null) unmatched.push(item);
    else if (match === "ambiguous") problems.push({ item, reason: "several books in Bookshelf could be this one" });
    else if (!match.isExact) inexact.push({ item, book: match.book });
    else if (!exact.has(match.book)) exact.set(match.book, item);
  }

  // Similar titles are only one book when one is its audiobook and the other its ebook: "Saltmarch" and
  // "Saltmarch: The Return" can't both be the stored "Saltmarch".
  const itemByBook = new Map(exact);
  for (const { item, book } of inexact) {
    const holder = exact.get(book);
    const hasRival = inexact.some(
      (other) => other.item !== item && other.book === book && other.item.hasAudiobook === item.hasAudiobook,
    );
    if (holder && holder.hasAudiobook === item.hasAudiobook) unmatched.push(item);
    else if (hasRival) problems.push({ item, reason: `another item could be "${book.title}" too` });
    else if (!itemByBook.has(book) || (item.hasAudiobook && !itemByBook.get(book)!.hasAudiobook)) {
      itemByBook.set(book, item);
    }
  }

  const newBooks: CatalogCreate[] = [];
  for (const item of unmatched) {
    const match = createBookMatcher(newBooks.map((b) => b.item))(item);
    if (match === "ambiguous") {
      problems.push({ item, reason: "several new books could be this one" });
      continue;
    }
    const isSameBook = match !== null && (match.isExact || match.book.hasAudiobook !== item.hasAudiobook);
    let create = isSameBook ? newBooks.find((b) => b.item === match.book) : undefined;
    if (!create) {
      create = { item, ebookItemId: null };
      newBooks.push(create);
    }
    if (item.hasEbook) create.ebookItemId ??= item.absItemId;
  }
  return { itemByBook, newBooks, problems };
}

// Hands out the numbers in each series, starting with those the given books have. Returns why a number can't be given,
// null when it can.
function seriesNumberClaims(
  books: BookshelfCatalogBook[],
): (seriesName: string | null, index: number | null, title: string) => string | null {
  const holders = new Map<string, string>();
  const claim = (seriesName: string | null, index: number | null, title: string): string | null => {
    if (seriesName === null || index === null) return null;
    const key = JSON.stringify([seriesName, index]);
    const holder = holders.get(key);
    if (holder !== undefined) return `"${holder}" is already ${seriesName} #${index}`;
    holders.set(key, title);
    return null;
  };
  for (const b of books) claim(b.series?.name ?? null, b.seriesIndex, b.title);
  return claim;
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
