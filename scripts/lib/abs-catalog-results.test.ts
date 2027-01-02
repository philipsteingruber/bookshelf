import { describe, expect, it } from "vitest";

import type { AbsCatalogBook } from "./abs-catalog-reader";
import { computeCatalogResults, type BookshelfCatalogBook } from "./abs-catalog-results";

function item(overrides: Partial<AbsCatalogBook> = {}): AbsCatalogBook {
  return {
    absItemId: "li_1",
    title: "Saltmarch",
    author: "Ada Marsh",
    authors: [{ name: "Ada Marsh" }],
    seriesName: null,
    seriesIndex: null,
    isbn: null,
    publishedYear: null,
    summary: null,
    tags: [],
    hasAudiobook: true,
    hasEbook: false,
    addedAt: 1,
    ...overrides,
  };
}

function book(overrides: Partial<BookshelfCatalogBook> = {}): BookshelfCatalogBook {
  return {
    id: 1,
    title: "Saltmarch",
    author: "Ada Marsh",
    series: null,
    seriesIndex: null,
    isbn: null,
    calibreId: null,
    absItemId: "li_1",
    publishedYear: null,
    summary: null,
    pageCount: 300,
    genres: [],
    ...overrides,
  };
}

describe("computeCatalogResults", () => {
  describe("creating", () => {
    it("creates a book Bookshelf doesn't have", () => {
      const { toCreate } = computeCatalogResults([item()], []);
      expect(toCreate.map((c) => c.item.absItemId)).toEqual(["li_1"]);
    });

    it("creates one book for an ebook and an audiobook of the same book", () => {
      const ebook = item({ absItemId: "li_ebook", hasAudiobook: false, hasEbook: true });
      const audiobook = item({ absItemId: "li_audio", title: "Saltmarch: A Novel" });
      expect(computeCatalogResults([ebook, audiobook], []).toCreate).toHaveLength(1);
    });

    it("takes a new book's details from the audiobook", () => {
      const ebook = item({ absItemId: "li_ebook", hasAudiobook: false, hasEbook: true });
      const audiobook = item({ absItemId: "li_audio", addedAt: 2 });
      const { toCreate } = computeCatalogResults([ebook, audiobook], []);
      expect(toCreate.map((c) => c.item.absItemId)).toEqual(["li_audio"]);
    });

    it("creates a second audiobook whose title only adds a subtitle", () => {
      const sequel = item({ absItemId: "li_2", title: "Saltmarch: The Return" });
      const { toCreate } = computeCatalogResults([item(), sequel], [book()]);
      expect(toCreate.map((c) => c.item.absItemId)).toEqual(["li_2"]);
    });

    it("reports an item that could be several books", () => {
      const books = [book({ id: 1, absItemId: null }), book({ id: 2, absItemId: null })];
      const { toCreate, links, problems } = computeCatalogResults([item()], books);
      expect([toCreate, links, problems.map((p) => p.item.absItemId)]).toEqual([[], [], ["li_1"]]);
    });

    it("reports a new book whose series number another book has", () => {
      const holder = book({
        title: "The Salt Road",
        absItemId: null,
        series: { id: "s1", name: "Tides" },
        seriesIndex: 2,
      });
      const { toCreate, problems } = computeCatalogResults([item({ seriesName: "Tides", seriesIndex: 2 })], [holder]);
      expect([toCreate, problems.map((p) => p.reason)]).toEqual([[], ['"The Salt Road" is already Tides #2']]);
    });

    it("takes the ebook for the page count from the other item", () => {
      const ebook = item({ absItemId: "li_ebook", hasAudiobook: false, hasEbook: true });
      const audiobook = item({ absItemId: "li_audio" });
      const { toCreate } = computeCatalogResults([audiobook, ebook], []);
      expect(toCreate[0]!.ebookItemId).toBe("li_ebook");
    });

    it("creates both books when only their subtitles differ", () => {
      const first = item({ absItemId: "li_a", title: "Saltmarch: Dawn" });
      const second = item({ absItemId: "li_b", title: "Saltmarch: Dusk" });
      expect(computeCatalogResults([first, second], []).toCreate).toHaveLength(2);
    });
  });

  describe("linking", () => {
    it("links a book found by its title", () => {
      const { links } = computeCatalogResults([item()], [book({ absItemId: null })]);
      expect(links.map((l) => l.newAbsItemId)).toEqual(["li_1"]);
    });

    it("links a book that comes from Calibre", () => {
      const { links } = computeCatalogResults([item()], [book({ absItemId: null, calibreId: 7 })]);
      expect(links).toHaveLength(1);
    });

    it("leaves a linked book's id alone", () => {
      expect(computeCatalogResults([item()], [book()]).links).toEqual([]);
    });

    it("links to the new item when the old one is gone", () => {
      const { links } = computeCatalogResults([item({ absItemId: "li_new" })], [book({ absItemId: "li_old" })]);
      expect(links.map((l) => l.newAbsItemId)).toEqual(["li_new"]);
    });

    it("links the item with the full title rather than one that adds a subtitle", () => {
      const sequel = item({ absItemId: "li_2", title: "Saltmarch: The Return", addedAt: 0 });
      const { links } = computeCatalogResults([sequel, item()], [book({ absItemId: null })]);
      expect(links.map((l) => l.newAbsItemId)).toEqual(["li_1"]);
    });

    it("links nothing when two audiobooks could be the book", () => {
      const items = ["Dawn", "Dusk"].map((name) => item({ absItemId: `li_${name}`, title: `Saltmarch: ${name}` }));
      const { links, problems } = computeCatalogResults(items, [book({ absItemId: null })]);
      expect([links, problems.length]).toEqual([[], 2]);
    });

    it("moves the link from the ebook to an audiobook added later", () => {
      const ebook = item({ hasAudiobook: false, hasEbook: true });
      const audiobook = item({ absItemId: "li_audio", addedAt: 2 });
      const { links } = computeCatalogResults([ebook, audiobook], [book()]);
      expect(links.map((l) => l.newAbsItemId)).toEqual(["li_audio"]);
    });
  });

  describe("details", () => {
    it("follows a title changed in Audiobookshelf", () => {
      const { metadataUpdates } = computeCatalogResults([item({ title: "The Salt Road" })], [book()]);
      expect(metadataUpdates.map((u) => u.newTitle)).toEqual(["The Salt Road"]);
    });

    it("leaves the details of a book that comes from Calibre alone", () => {
      const changed = item({ title: "The Salt Road", tags: ["Horror"] });
      const { metadataUpdates, genreUpdates } = computeCatalogResults([changed], [book({ calibreId: 7 })]);
      expect([metadataUpdates, genreUpdates]).toEqual([[], []]);
    });

    it("changes nothing when Audiobookshelf's fields are empty", () => {
      const filled = book({
        author: "Ada Marsh & Bea Quill",
        series: { id: "s1", name: "Tides" },
        seriesIndex: 2,
        isbn: "9780000000001",
        publishedYear: 2020,
        summary: "A summary.",
        genres: ["Horror"],
      });
      const { metadataUpdates, genreUpdates } = computeCatalogResults(
        [item({ author: "Unknown", authors: [] })],
        [filled],
      );
      expect([metadataUpdates, genreUpdates]).toEqual([[], []]);
    });

    it("keeps the series number when Audiobookshelf has the series without one", () => {
      const numbered = book({ series: { id: "s1", name: "Tides" }, seriesIndex: 2 });
      expect(computeCatalogResults([item({ seriesName: "Tides" })], [numbered]).metadataUpdates).toEqual([]);
    });

    it("drops the old series number when the book moves to a series without one", () => {
      const numbered = book({ series: { id: "s1", name: "Tides" }, seriesIndex: 2 });
      const { metadataUpdates } = computeCatalogResults([item({ seriesName: "Roads" })], [numbered]);
      expect(metadataUpdates[0]!.newSeries).toEqual({ name: "Roads", index: null });
    });

    it("keeps the series when another book has the new number", () => {
      const holder = book({
        id: 2,
        title: "The Salt Road",
        absItemId: null,
        series: { id: "s1", name: "Tides" },
        seriesIndex: 2,
      });
      const { metadataUpdates, problems } = computeCatalogResults(
        [item({ seriesName: "Tides", seriesIndex: 2 })],
        [book(), holder],
      );
      expect([metadataUpdates, problems.length]).toEqual([[], 1]);
    });

    it("lets two books swap their series numbers", () => {
      const series = { id: "s1", name: "Tides" };
      const books = [1, 2].map((n) =>
        book({ id: n, title: `Tide ${n}`, absItemId: `li_${n}`, series, seriesIndex: n }),
      );
      const items = [1, 2].map((n) =>
        item({ title: `Tide ${n}`, absItemId: `li_${n}`, seriesName: "Tides", seriesIndex: 3 - n }),
      );
      const { metadataUpdates } = computeCatalogResults(items, books);
      expect(metadataUpdates.map((u) => u.newSeries?.index)).toEqual([2, 1]);
    });

    it("replaces the genres with Audiobookshelf's", () => {
      const { genreUpdates } = computeCatalogResults([item({ tags: ["fantasy"] })], [book({ genres: ["Horror"] })]);
      expect(genreUpdates.map((u) => u.newGenres)).toEqual([["Fantasy"]]);
    });
  });

  describe("reporting", () => {
    it("lists a book whose item is gone", () => {
      expect(computeCatalogResults([], [book()]).gone.map((b) => b.id)).toEqual([1]);
    });

    it("doesn't list a book that was never in Audiobookshelf as gone", () => {
      expect(computeCatalogResults([], [book({ absItemId: null })]).gone).toEqual([]);
    });

    it("lists a book without a page count", () => {
      const { withoutPageCount } = computeCatalogResults([item()], [book({ pageCount: null })]);
      expect(withoutPageCount.map((b) => b.id)).toEqual([1]);
    });
  });
});
