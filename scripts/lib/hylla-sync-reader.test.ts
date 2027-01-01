import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { hyllaSettingsFrom, readHyllaSyncData } from "./hylla-sync-reader";

const LOGIN = `Basic ${Buffer.from("anna:sesame").toString("base64")}`;
const ABS_TOKEN = "abs-token";

interface Reply {
  status?: number;
  body: unknown;
}

function item(id: string, title: string): object {
  return { id, media: { metadata: { title, authorName: "Ilsa Varn", isbn: null, asin: null } } };
}

function link(itemId: string, percentage: number | null, receivedAt = "2026-03-01T20:15:04Z"): object {
  const position = percentage === null ? null : { place: "/body", percentage, device: "Kobo", received_at: receivedAt };
  return { item_id: itemId, file_hash: "f7eab7f4fd0cbb302e29052b5c15cd55", position };
}

describe("readHyllaSyncData", () => {
  let server: Server;
  let url: string;
  let replies: Record<string, Reply>;

  // One server plays both Hylla and Audiobookshelf; each checks its own login.
  beforeEach(async () => {
    replies = {
      "/api/links": { body: { links: [] } },
      "/api/libraries": {
        body: {
          libraries: [
            { id: "audio", name: "Audiobooks", mediaType: "book" },
            { id: "ebooks", name: "Ebooks", mediaType: "book" },
            { id: "pods", name: "Podcasts", mediaType: "podcast" },
          ],
        },
      },
      "/api/libraries/audio/items": { body: { results: [item("li_both", "The Copper Tide")] } },
      "/api/libraries/ebooks/items": { body: { results: [item("li_ebook", "The Salt Road")] } },
    };
    server = createServer((req, res) => {
      const path = (req.url ?? "").split("?")[0]!;
      const expected = path === "/api/links" ? LOGIN : `Bearer ${ABS_TOKEN}`;
      const reply = req.headers.authorization === expected ? replies[path] : { status: 401, body: {} };
      res.writeHead(reply ? (reply.status ?? 200) : 404, { "Content-Type": "application/json" });
      res.end(JSON.stringify(reply?.body ?? {}));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  function read(links: object[]): ReturnType<typeof readHyllaSyncData> {
    replies["/api/links"] = { body: { links } };
    return readHyllaSyncData(url, ABS_TOKEN, { url, user: "anna", password: "sesame" });
  }

  it("reads the position in an ebook that has no audiobook", async () => {
    expect(await read([link("li_ebook", 0.403)])).toEqual([
      {
        kind: "ebook",
        absLibraryItemId: "li_ebook",
        title: "The Salt Road",
        author: "Ilsa Varn",
        isbn: null,
        progressPercent: 40.3,
        isFinished: false,
        startedAt: new Date("2026-03-01T20:15:04Z"),
        finishedAt: null,
        progressUpdatedAt: new Date("2026-03-01T20:15:04Z"),
      },
    ]);
  });

  it("reads the position in an ebook that shares its item with an audiobook", async () => {
    expect(await read([link("li_both", 0.5)])).toMatchObject([{ title: "The Copper Tide", progressPercent: 50 }]);
  });

  it("leaves out a downloaded ebook nobody has a position in", async () => {
    expect(await read([link("li_ebook", null)])).toEqual([]);
  });

  it("uses the newest position when the ebook was replaced", async () => {
    const links = [
      link("li_ebook", 0.2, "2026-03-03T00:00:00Z"),
      link("li_ebook", 0.6, "2026-03-01T00:00:00Z"),
      link("li_ebook", null),
    ];
    expect(await read(links)).toMatchObject([{ progressPercent: 20 }]);
  });

  it("leaves out an ebook that is gone from Audiobookshelf", async () => {
    expect(await read([link("li_deleted", 0.5)])).toEqual([]);
  });

  it("reports an ebook read to the end as finished when its last position arrived", async () => {
    expect(await read([link("li_ebook", 1)])).toMatchObject([
      { isFinished: true, startedAt: null, finishedAt: new Date("2026-03-01T20:15:04Z") },
    ]);
  });

  it("doesn't round an almost finished ebook up to finished", async () => {
    expect(await read([link("li_ebook", 0.998)])).toMatchObject([{ progressPercent: 99.8, isFinished: false }]);
  });

  it("fails when Hylla refuses the login", async () => {
    replies["/api/links"] = { status: 401, body: {} };
    await expect(readHyllaSyncData(url, ABS_TOKEN, { url, user: "anna", password: "sesame" })).rejects.toThrow(
      "Hylla request to /api/links failed: 401",
    );
  });
});

describe("hyllaSettingsFrom", () => {
  it("is null when nothing is set", () => {
    expect(hyllaSettingsFrom({})).toBeNull();
  });

  it("reads the server and login", () => {
    expect(hyllaSettingsFrom({ HYLLA_URL: "http://hylla/", HYLLA_USER: "anna", HYLLA_PASSWORD: "sesame" })).toEqual({
      url: "http://hylla",
      user: "anna",
      password: "sesame",
    });
  });

  it("names the variables a partial configuration lacks", () => {
    expect(() => hyllaSettingsFrom({ HYLLA_USER: "anna" })).toThrow("set HYLLA_URL, HYLLA_PASSWORD");
  });
});
