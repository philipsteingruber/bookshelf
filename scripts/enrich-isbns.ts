import { config as loadEnv } from "dotenv";

loadEnv();
loadEnv({ path: ".env.local", override: false });

import { existsSync } from "node:fs";
import { parseArgs } from "node:util";

import Database from "better-sqlite3";

import { DEFAULT_CALIBRE_DB, extractErrorMessage } from "./lib/calibre-constants";
import { startContainer, stopContainer } from "./lib/docker";
import { isLookupFailure, isLookupOutage, resolveIsbn, type LookupResult, type Searcher } from "./lib/isbn-lookup";
import { isValidIsbn10, isValidIsbn13 } from "./lib/isbn-utils";
import { exitOnError } from "./lib/script-exit";
import { partitionExcluded } from "./lib/sync-exclusions";

const OPENLIBRARY_SEARCH = "https://openlibrary.org/search.json";
const GOOGLE_BOOKS_SEARCH = "https://www.googleapis.com/books/v1/volumes";
const OL_DELAY_MS = 500;
const GB_DELAY_MS = 300;
const OL_USER_AGENT = "bookshelf-enrich-isbns/1.0 (personal library enrichment script; philip.steingruber@gmail.com)";

// Books confirmed to have no ISBN at all (e.g. Kindle-only releases with just
// an ASIN). Without this they'd be searched and logged as NOT FOUND every
// night. Keyed on Calibre id, not title, so a metadata edit can't re-admit one.
const NO_ISBN_CALIBRE_IDS: ReadonlySet<number> = new Set([
  613, // Candy Lips: A Sapphic Halloween Novella — ASIN only (B0CJQFJG3X)
]);

// ─── Types ────────────────────────────────────────────────────────────────────

interface CalibreBook {
  calibreId: number;
  title: string;
  author: string;
}

interface MatchResult extends LookupResult {
  calibreBook: CalibreBook;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const sleep = (ms: number): Promise<void> => new Promise<void>((resolve) => setTimeout(resolve, ms));

const GB_RETRY_DELAYS_MS = [1000, 2000];

async function fetchGoogleBooksWithRetry(url: string): Promise<Response> {
  let lastRes: Response | undefined;
  for (let attempt = 0; attempt <= GB_RETRY_DELAYS_MS.length; attempt++) {
    // No timeout here previously meant a stalled request would hang forever
    // instead of hitting this function's own retry logic — see the sibling
    // fix in sync-calibre.ts's uploadCover() (docs/kb/bookshelf.md, 2026-08-24).
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (res.ok || res.status < 500) return res;
    lastRes = res;
    if (attempt < GB_RETRY_DELAYS_MS.length) await sleep(GB_RETRY_DELAYS_MS[attempt]);
  }
  return lastRes!;
}

// ─── OpenLibrary ──────────────────────────────────────────────────────────────

interface OlDoc {
  key: string;
  title: string;
  author_name?: string[];
  isbn?: string[];
}

async function searchOpenLibrary(title: string, author: string): Promise<{ isbn: string; matchTitle: string } | null> {
  const authorLastName =
    author
      .split(/[\s,|]+/)
      .filter(Boolean)
      .at(-1) ?? author;
  const params = new URLSearchParams({
    title,
    author: authorLastName,
    limit: "1",
    fields: "key,title,author_name,isbn",
  });

  const res = await fetch(`${OPENLIBRARY_SEARCH}?${params}`, {
    headers: { "User-Agent": OL_USER_AGENT },
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) throw new Error(`OpenLibrary HTTP ${res.status}`);

  const data = (await res.json()) as { docs: OlDoc[] };
  const doc = data.docs[0];
  if (!doc?.isbn?.length) return null;

  const isbn13 = doc.isbn.find(isValidIsbn13);
  const isbn10 = doc.isbn.find(isValidIsbn10);
  const isbn = isbn13 ?? isbn10;
  if (!isbn) return null;

  return {
    isbn,
    matchTitle: doc.title,
  };
}

// ─── Google Books ─────────────────────────────────────────────────────────────

interface GbItem {
  id: string;
  volumeInfo: {
    title: string;
    authors?: string[];
    industryIdentifiers?: Array<{ type: string; identifier: string }>;
  };
}

async function searchGoogleBooks(title: string, author: string): Promise<{ isbn: string; matchTitle: string } | null> {
  const key = process.env.GOOGLE_BOOKS_API_KEY;
  if (!key) throw new Error("GOOGLE_BOOKS_API_KEY is not set");

  const params = new URLSearchParams({
    q: `intitle:${title} inauthor:${author}`,
    maxResults: "1",
    fields: "items(id,volumeInfo(title,authors,industryIdentifiers))",
    key,
  });

  const res = await fetchGoogleBooksWithRetry(`${GOOGLE_BOOKS_SEARCH}?${params}`);
  if (!res.ok) throw new Error(`Google Books HTTP ${res.status}`);

  const data = (await res.json()) as { items?: GbItem[] };
  const item = data.items?.[0];
  if (!item) return null;

  const ids = item.volumeInfo.industryIdentifiers ?? [];
  const isbn13Raw = ids.find((i) => i.type === "ISBN_13")?.identifier ?? null;
  const isbn10Raw = ids.find((i) => i.type === "ISBN_10")?.identifier ?? null;
  const isbn13 = isbn13Raw && isValidIsbn13(isbn13Raw) ? isbn13Raw : null;
  const isbn10 = isbn10Raw && isValidIsbn10(isbn10Raw) ? isbn10Raw : null;
  const isbn = isbn13 ?? isbn10;
  if (!isbn) return null;

  return {
    isbn,
    matchTitle: item.volumeInfo.title,
  };
}

// ─── Calibre ──────────────────────────────────────────────────────────────────

function readMissingBooks(calibreDbPath: string): CalibreBook[] {
  const db = new Database(calibreDbPath, { readonly: true });
  try {
    const rows = db
      .prepare(
        `SELECT b.id, b.title, MIN(a.name) AS author
         FROM books b
         LEFT JOIN books_authors_link bal ON b.id = bal.book
         LEFT JOIN authors a ON bal.author = a.id
         WHERE NOT EXISTS (SELECT 1 FROM identifiers WHERE book = b.id AND type = 'isbn')
         GROUP BY b.id, b.title
         ORDER BY b.title`,
      )
      .all() as Array<{ id: number; title: string; author: string | null }>;

    return rows.map((r) => ({
      calibreId: r.id,
      title: r.title,
      author: r.author ?? "Unknown",
    }));
  } finally {
    db.close();
  }
}

function writeIsbns(calibreDbPath: string, results: MatchResult[]): string[] {
  const db = new Database(calibreDbPath);
  const errors: string[] = [];
  try {
    const upsert = db.prepare(
      `INSERT INTO identifiers (book, type, val)
       VALUES (?, ?, ?)
       ON CONFLICT (book, type) DO UPDATE SET val = excluded.val`,
    );

    for (const { calibreBook, match, confidence } of results) {
      if (!match || confidence === "suspicious") continue;
      try {
        upsert.run(calibreBook.calibreId, "isbn", match.isbn);
      } catch (err) {
        errors.push(`"${calibreBook.title}": ${extractErrorMessage(err)}`);
      }
    }
  } finally {
    db.close();
  }
  return errors;
}

// ─── Matching ─────────────────────────────────────────────────────────────────

/** OpenLibrary first, Google Books as the fallback when a key is set. Each call is followed by its rate-limit delay. */
function buildSearchers(): Searcher[] {
  const withDelay = (search: Searcher["search"], delayMs: number): Searcher["search"] => {
    return async (title, author) => {
      try {
        return await search(title, author);
      } finally {
        await sleep(delayMs);
      }
    };
  };

  const searchers: Searcher[] = [{ source: "openlibrary", search: withDelay(searchOpenLibrary, OL_DELAY_MS) }];
  if (process.env.GOOGLE_BOOKS_API_KEY) {
    searchers.push({ source: "google", search: withDelay(searchGoogleBooks, GB_DELAY_MS) });
  }
  return searchers;
}

async function resolveAll(books: CalibreBook[]): Promise<MatchResult[]> {
  const searchers = buildSearchers();
  const results: MatchResult[] = [];
  for (const book of books) {
    process.stdout.write(`  Searching: ${book.title}… `);
    const result = await resolveIsbn(book, searchers);
    for (const failure of result.failures) process.stdout.write(`\n  ⚠ ${failure} failed\n`);
    if (result.match?.source && result.confidence === "exact") process.stdout.write(`✓ (${result.match.source})\n`);
    else if (result.match) process.stdout.write(`⚠ (title mismatch: "${result.match.matchTitle}")\n`);
    else if (isLookupFailure(result)) process.stdout.write("✗ (lookup failed)\n");
    else process.stdout.write("✗ (not found)\n");
    results.push({ ...result, calibreBook: book });
  }
  return results;
}

// ─── Output ───────────────────────────────────────────────────────────────────

function printResults(results: MatchResult[], apply: boolean): void {
  const mode = apply ? "APPLYING" : "DRY RUN";
  console.log(`\n=== ISBN Enrichment — ${mode} ===\n`);

  const exact = results.filter((r) => r.confidence === "exact");
  const suspicious = results.filter((r) => r.confidence === "suspicious");
  const lookupFailed = results.filter(isLookupFailure);
  const notFound = results.filter((r) => r.confidence === "none" && !isLookupFailure(r));

  const writeLabel = apply ? "WRITTEN" : "WOULD WRITE";
  console.log(`${writeLabel} (${exact.length})`);
  for (const { calibreBook, match } of exact) {
    console.log(`  • ${calibreBook.title} — ${calibreBook.author}`);
    console.log(`    → ${match!.isbn} (via ${match!.source})`);
  }

  if (suspicious.length > 0) {
    console.log(`\n✗ SUSPICIOUS MATCHES — SKIPPED (${suspicious.length})`);
    for (const { calibreBook, match } of suspicious) {
      console.log(`  • ${calibreBook.title} — ${calibreBook.author}`);
      console.log(`    API returned: "${match!.matchTitle}" (${match!.source})`);
    }
  }

  if (notFound.length > 0) {
    console.log(`\nNOT FOUND (${notFound.length})`);
    for (const { calibreBook } of notFound) {
      console.log(`  • ${calibreBook.title} — ${calibreBook.author}`);
    }
  }

  if (lookupFailed.length > 0) {
    console.log(`\nLOOKUP FAILED (${lookupFailed.length})`);
    for (const { calibreBook, failures } of lookupFailed) {
      console.log(`  • ${calibreBook.title} — ${calibreBook.author}`);
      for (const failure of failures) console.log(`    ${failure}`);
    }
  }

  const pad = (n: number): string => String(n).padStart(3);
  const olCount = exact.filter((r) => r.match?.source === "openlibrary").length;
  const gbCount = exact.filter((r) => r.match?.source === "google").length;

  console.log("\n=== Summary ===");
  console.log(`Via OpenLibrary:    ${pad(olCount)}`);
  console.log(`Via Google Books:   ${pad(gbCount)}`);
  console.log(`Suspicious (skip):  ${pad(suspicious.length)}`);
  console.log(`Not found:          ${pad(notFound.length)}`);
  console.log(`Lookup failed:      ${pad(lookupFailed.length)}`);

  if (!apply && exact.length > 0) {
    console.log("\nRun with --apply to write to Calibre.");
  }
}

// ─── Entry point ──────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== "--"),
    options: {
      apply: { type: "boolean", default: false },
      "calibre-db": { type: "string", default: DEFAULT_CALIBRE_DB },
    },
  });

  const apply = values.apply ?? false;
  const calibreDbPath = (values["calibre-db"] as string | undefined) ?? DEFAULT_CALIBRE_DB;

  if (!existsSync(calibreDbPath)) {
    console.error(`Error: Calibre database not found at "${calibreDbPath}"`);
    process.exit(1);
  }

  await stopContainer();

  try {
    console.log(`Reading Calibre library from: ${calibreDbPath}`);
    const { kept: books, skipped } = partitionExcluded(
      readMissingBooks(calibreDbPath),
      (b) => b.calibreId,
      NO_ISBN_CALIBRE_IDS,
    );
    for (const b of skipped) {
      console.log(`EXCLUDED (no ISBN exists): ${b.title} [calibre ${b.calibreId}]`);
    }
    console.log(`Found ${books.length} books missing ISBN\n`);

    if (books.length === 0) {
      console.log("All books already have ISBNs.");
      return;
    }

    console.log("Querying APIs…");
    const results = await resolveAll(books);

    printResults(results, apply);

    if (isLookupOutage(results)) {
      console.error("\nEvery lookup failed: the lookup services look unreachable, so no ISBNs were resolved.");
      process.exitCode = 1;
    }

    if (apply) {
      const errors = writeIsbns(calibreDbPath, results);
      if (errors.length > 0) {
        console.error(`\n=== Errors (${errors.length}) ===`);
        for (const msg of errors) console.error(`  ✗ ${msg}`);
        process.exitCode = 1;
      }
    }
  } finally {
    await startContainer();
  }
}

main().catch(exitOnError);
