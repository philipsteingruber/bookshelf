import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readAbsCatalog, type AbsCatalogBook } from "./abs-catalog-reader";

const ABS_TOKEN = "abs-token";

const METADATA = {
  title: "The Copper Tide",
  authors: [{ name: "Ilsa Varn" }, { name: "Bea Quill" }],
  series: [{ name: "Tides", sequence: "2.5" }],
  genres: ["Fantasy"],
  publishedYear: "2019",
  description: "<p>First.</p><p>Second.</p>",
  isbn: "9780000000001",
};

function item(id: string, metadata: object = {}, media: object = {}): object {
  return {
    id,
    addedAt: 1700000000000,
    media: { metadata: { ...METADATA, ...metadata }, numAudioFiles: 1, ebookFormat: "epub", ...media },
  };
}

describe("readAbsCatalog", () => {
  let server: Server;
  let url: string;
  let items: Record<string, object[]>;

  beforeEach(async () => {
    items = { audio: [], ebooks: [] };
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const path = (req.url ?? "").split("?")[0]!;
        const all = Object.values(items).flat() as { id: string }[];
        const replies: Record<string, () => unknown> = {
          "GET /api/libraries": () => ({
            libraries: [
              { id: "audio", name: "Audiobooks", mediaType: "book" },
              { id: "ebooks", name: "Ebooks", mediaType: "book" },
              { id: "pods", name: "Podcasts", mediaType: "podcast" },
            ],
          }),
          "GET /api/libraries/audio/items": () => ({ results: items.audio }),
          "GET /api/libraries/ebooks/items": () => ({ results: items.ebooks }),
          "POST /api/items/batch/get": () => {
            const { libraryItemIds } = JSON.parse(body) as { libraryItemIds: string[] };
            return { libraryItems: all.filter((i) => libraryItemIds.includes(i.id)) };
          },
        };
        const reply =
          req.headers.authorization === `Bearer ${ABS_TOKEN}` ? replies[`${req.method} ${path}`] : undefined;
        // Audiobookshelf refuses a batch request without ids.
        const refused = !reply || (path.endsWith("/batch/get") && !body.includes("li_"));
        res.writeHead(refused ? 403 : 200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(refused ? {} : reply()));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  async function readOne(metadata: object = {}, media: object = {}): Promise<AbsCatalogBook> {
    items.audio = [item("li_1", metadata, media)];
    return (await readAbsCatalog(url, ABS_TOKEN))[0]!;
  }

  it("reads a book's details", async () => {
    expect(await readOne()).toEqual({
      absItemId: "li_1",
      title: "The Copper Tide",
      author: "Ilsa Varn & Bea Quill",
      authors: [{ name: "Ilsa Varn" }, { name: "Bea Quill" }],
      seriesName: "Tides",
      seriesIndex: 2.5,
      isbn: "9780000000001",
      publishedYear: 2019,
      summary: "First.\n\nSecond.",
      tags: ["Fantasy"],
      hasAudiobook: true,
      hasEbook: true,
      addedAt: 1700000000000,
    });
  });

  it("reads every book library", async () => {
    items = { audio: [item("li_1")], ebooks: [item("li_2")] };
    expect((await readAbsCatalog(url, ABS_TOKEN)).map((b) => b.absItemId)).toEqual(["li_1", "li_2"]);
  });

  it("returns no books when the libraries are empty", async () => {
    expect(await readAbsCatalog(url, ABS_TOKEN)).toEqual([]);
  });

  it("collapses repeated spaces in an author's name", async () => {
    expect((await readOne({ authors: [{ name: "Ilsa   Varn" }] })).authors).toEqual([{ name: "Ilsa Varn" }]);
  });

  it("trims the series name", async () => {
    expect((await readOne({ series: [{ name: "Tides ", sequence: "1" }] })).seriesName).toBe("Tides");
  });

  it.each(["", null, "one"])("reads a series without a usable number (%j) as unnumbered", async (sequence) => {
    expect((await readOne({ series: [{ name: "Tides", sequence }] })).seriesIndex).toBeNull();
  });

  it("reads empty fields as missing", async () => {
    const book = await readOne({ isbn: "", publishedYear: "", description: "", series: [] });
    expect([book.isbn, book.publishedYear, book.summary, book.seriesName]).toEqual([null, null, null, null]);
  });

  it("counts only an EPUB as an ebook, since no other format has its pages counted", async () => {
    expect((await readOne({}, { ebookFormat: "pdf" })).hasEbook).toBe(false);
  });
});
