import "dotenv/config";

import { parseArgs } from "node:util";

import { applyCatalogCreates, applyLinks } from "./lib/abs-catalog-apply";
import { readAbsCatalog } from "./lib/abs-catalog-reader";
import { computeCatalogResults, type CatalogCreate, type CatalogResults } from "./lib/abs-catalog-results";
import { DEFAULT_ABS_URL, fetchAbsFile, resolveBookLibraryId } from "./lib/abs-client";
import { readAbsSyncData, type AbsBookSync } from "./lib/abs-sync-reader";
import { extractErrorMessage } from "./lib/calibre-constants";
import { applyGenreUpdates, applyMetadataUpdates } from "./lib/calibre-sync-apply";
import { uploadCoverImage } from "./lib/cover-upload";
import { toGenreNames } from "./lib/genre-allowlist";
import { hyllaSettingsFrom, readHyllaSyncData } from "./lib/hylla-sync-reader";
import { exitOnError } from "./lib/script-exit";
import { makeScriptParser } from "./lib/script-parser";
import { EXCLUDED_ABS_ITEM_IDS, partitionExcluded } from "./lib/sync-exclusions";
import { applyAbsResults } from "./lib/abs-sync-apply";
import { computeAbsResults, type AbsSyncResults } from "./lib/abs-sync-results";
import { estimateKepubPageCount } from "@/lib/book";
import prisma from "@/lib/prisma";
import { HISTORY_MARKER_DATES_QUERY, latestAbandonmentDate, latestRestartDate } from "@/lib/reading/progress-kind";

// ─── Output ───────────────────────────────────────────────────────────────────

function formatBook(title: string, author: string): string {
  return `${title} — ${author}`;
}

function formatSeries(name: string | null, index: number | null): string {
  if (name === null) return "(none)";
  return index === null ? name : `${name} #${index}`;
}

function printCatalogResults(results: CatalogResults, apply: boolean): void {
  const label = (done: string, planned: string, count: number): string => `\n${apply ? done : planned} (${count})`;

  console.log(label("CREATING", "WOULD CREATE", results.toCreate.length));
  for (const { item, ebookItemId } of results.toCreate) {
    console.log(`  • ${formatBook(item.title, item.author)}`);
    const pages = ebookItemId === null ? "no ebook, so no page count" : "page count from the ebook";
    const genres = toGenreNames(item.tags).join(", ") || "(none)";
    console.log(`    Series: ${formatSeries(item.seriesName, item.seriesIndex)} | Genres: ${genres} | ${pages}`);
  }

  // The first run links every book, so only their number is shown.
  console.log(label("LINKING TO ABS", "WOULD LINK TO ABS", results.links.length));

  console.log(label("UPDATING DETAILS", "WOULD UPDATE DETAILS", results.metadataUpdates.length));
  for (const u of results.metadataUpdates) {
    const book = u.bookshelfBook;
    console.log(`  • ${formatBook(book.title, book.author)}`);
    if (u.newTitle !== null) console.log(`    Title: → "${u.newTitle}"`);
    if (u.newAuthor !== null) console.log(`    Author: → "${u.newAuthor}"`);
    if (u.newIsbn !== null) console.log(`    ISBN: ${u.newIsbn}`);
    if (u.newPublishedYear !== null) console.log(`    Year: ${u.newPublishedYear}`);
    if (u.newSummary !== null) console.log(`    Summary: ${u.newSummary.slice(0, 80)}…`);
    if (u.newSeries !== null) {
      const from = formatSeries(book.series?.name ?? null, book.seriesIndex);
      console.log(`    Series: ${from} → ${formatSeries(u.newSeries.name, u.newSeries.index)}`);
    }
  }

  console.log(label("UPDATING GENRES", "WOULD UPDATE GENRES", results.genreUpdates.length));
  for (const { bookshelfBook, newGenres } of results.genreUpdates) {
    console.log(`  • ${formatBook(bookshelfBook.title, bookshelfBook.author)}`);
    console.log(`    ${bookshelfBook.genres.join(", ") || "(none)"} → ${newGenres.join(", ")}`);
  }

  if (results.problems.length > 0) {
    console.log(`\nTO CORRECT IN ABS (${results.problems.length})`);
    for (const { item, reason } of results.problems) {
      console.log(`  • ${formatBook(item.title, item.author)}`);
      console.log(`    ${reason}`);
    }
  }

  const reports = [
    ["NO LONGER IN ABS", results.gone],
    ["NO PAGE COUNT, SO NOT IN THE READING STATS", results.withoutPageCount],
  ] as const;
  for (const [heading, books] of reports) {
    if (books.length === 0) continue;
    console.log(`\n${heading} (${books.length})`);
    for (const b of books) console.log(`  • ${formatBook(b.title, b.author)}`);
  }
}

function printResults(results: AbsSyncResults, apply: boolean): void {
  const statusLabel = apply ? "UPDATED STATUS" : "WOULD UPDATE STATUS";
  const statusUpdatesWithStatus = results.statusUpdates.filter((u) => u.newStatus !== null);
  console.log(`\n${statusLabel} (${statusUpdatesWithStatus.length})`);
  for (const { bookshelfBook, newStatus, newFinishedAt } of statusUpdatesWithStatus) {
    const finished = newFinishedAt ? ` | Finished: ${newFinishedAt.toISOString().slice(0, 10)}` : "";
    console.log(`  • ${formatBook(bookshelfBook.title, bookshelfBook.author)}`);
    console.log(`    ${bookshelfBook.status} → ${newStatus}${finished}`);
  }

  const progressLabel = apply ? "LOGGED PROGRESS" : "WOULD LOG PROGRESS";
  console.log(`\n${progressLabel} (${results.progressUpdates.length})`);
  for (const { bookshelfBook, newProgress } of results.progressUpdates) {
    console.log(`  • ${formatBook(bookshelfBook.title, bookshelfBook.author)}`);
    console.log(`    ${bookshelfBook.progress}% → ${newProgress}%`);
  }

  if (results.progressSkips.length > 0) {
    console.log(`\nSKIPPED — NO PROGRESS INCREASE (${results.progressSkips.length})`);
    for (const { absBook, bookshelfBook } of results.progressSkips) {
      console.log(`  • ${formatBook(bookshelfBook.title, bookshelfBook.author)}`);
      console.log(`    Already at ${bookshelfBook.progress}%, the ${absBook.kind} is at ${absBook.progressPercent}%`);
    }
  }

  console.log(`\nNOT MATCHED IN BOOKSHELF (${results.notInBookshelf.length})`);
  for (const b of results.notInBookshelf) {
    console.log(`  • ${formatBook(b.title, b.author)} (${b.kind}, ${b.progressPercent}%)`);
  }

  if (!apply) {
    const pad = (n: number): string => String(n).padStart(3);
    console.log("\n=== Summary ===");
    console.log(`Would update status:  ${pad(statusUpdatesWithStatus.length)}`);
    console.log(`Would log progress:   ${pad(results.progressUpdates.length)}`);
    if (results.progressSkips.length > 0) {
      console.log(`Skipped (no change):  ${pad(results.progressSkips.length)}`);
    }
    console.log(`Not matched:          ${pad(results.notInBookshelf.length)}`);
    console.log("\nRun with --apply to write changes.");
  }
}

function printApplySummary(results: AbsSyncResults, statusErrors: string[], progressErrors: string[]): void {
  const pad = (n: number): string => String(n).padStart(3);
  const statusUpdatesWithStatus = results.statusUpdates.filter((u) => u.newStatus !== null);
  console.log("\n=== Summary ===");
  console.log(`Updated status:       ${pad(statusUpdatesWithStatus.length - statusErrors.length)}`);
  console.log(`Logged progress:      ${pad(results.progressUpdates.length - progressErrors.length)}`);
  if (results.progressSkips.length > 0) {
    console.log(`Skipped (no change):  ${pad(results.progressSkips.length)}`);
  }
  console.log(`Not matched:          ${pad(results.notInBookshelf.length)}`);
}

// ─── Apply ────────────────────────────────────────────────────────────────────

// Best-effort on purpose: without its cover or page count the book is still created.
async function loadFiles(
  absUrl: string,
  absToken: string,
  { item, ebookItemId }: CatalogCreate,
): Promise<{ coverUrl: string | null; pageCount: number | null }> {
  let coverUrl: string | null = null;
  try {
    const cover = await fetchAbsFile(absUrl, absToken, item.absItemId, "cover");
    coverUrl = await uploadCoverImage(cover.data, cover.contentType ?? "image/jpeg", item.title);
  } catch (err) {
    console.warn(`  ⚠ Could not get the cover of "${item.title}": ${extractErrorMessage(err)}`);
  }
  let pageCount: number | null = null;
  if (ebookItemId !== null) {
    try {
      const ebook = await fetchAbsFile(absUrl, absToken, ebookItemId, "ebook");
      pageCount = await estimateKepubPageCount(ebook.data, makeScriptParser());
    } catch (err) {
      console.warn(`  ⚠ Could not estimate page count for "${item.title}": ${extractErrorMessage(err)}`);
    }
  }
  return { coverUrl, pageCount };
}

/** Creates and updates Bookshelf's books from Audiobookshelf's. Returns one error string per failed write. */
async function syncCatalog(absUrl: string, absToken: string, userId: string, apply: boolean): Promise<string[]> {
  const { kept: items } = partitionExcluded(
    await readAbsCatalog(absUrl, absToken),
    (b) => b.absItemId,
    EXCLUDED_ABS_ITEM_IDS,
  );
  console.log(`Loaded ${items.length} books from ABS`);

  const books = await prisma.book.findMany({
    where: { userId },
    select: {
      id: true,
      title: true,
      author: true,
      series: { select: { id: true, name: true } },
      seriesIndex: true,
      isbn: true,
      calibreId: true,
      absItemId: true,
      publishedYear: true,
      summary: true,
      pageCount: true,
      genres: { select: { name: true } },
    },
  });
  const results = computeCatalogResults(
    items,
    books.map((b) => ({ ...b, genres: b.genres.map((g) => g.name) })),
  );
  printCatalogResults(results, apply);
  if (!apply) return [];

  return [
    // Links first: a book found by a title that then changes is found by its item from here on.
    ...(await applyLinks(prisma, results.links)),
    ...(await applyMetadataUpdates(prisma, results.metadataUpdates, userId)),
    ...(await applyGenreUpdates(prisma, results.genreUpdates, userId)),
    ...(await applyCatalogCreates(prisma, results.toCreate, userId, (book) => loadFiles(absUrl, absToken, book))),
  ];
}

// ─── Entry point ──────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      apply: { type: "boolean", default: false },
      "abs-url": { type: "string", default: DEFAULT_ABS_URL },
      "library-id": { type: "string" },
      "user-email": { type: "string" },
    },
  });

  const apply = values.apply ?? false;
  const absUrl = (values["abs-url"] as string | undefined) ?? DEFAULT_ABS_URL;
  const userEmail = (values["user-email"] as string | undefined) ?? process.env.CALIBRE_SYNC_USER_EMAIL;
  const absToken = process.env.ABS_TOKEN;

  if (!absToken) {
    console.error("Error: ABS_TOKEN env var is not set — add it to /etc/environment or ~/.profile");
    process.exit(1);
  }

  if (!userEmail) {
    console.error("Error: No user specified. Set CALIBRE_SYNC_USER_EMAIL in .env or pass --user-email");
    process.exit(1);
  }

  if (!process.env.DATABASE_URL) {
    console.error("Error: DATABASE_URL environment variable is not set");
    process.exit(1);
  }

  const user = await prisma.user.findFirst({ where: { email: userEmail } });
  if (!user) {
    console.error(`Error: No bookshelf user found with email "${userEmail}"`);
    process.exit(1);
  }

  const libraryId = (values["library-id"] as string | undefined) ?? (await resolveBookLibraryId(absUrl, absToken));

  let exitCode = 0;

  console.log(`Reading ABS library from: ${absUrl} (library ${libraryId})`);
  const audiobooks = await readAbsSyncData(absUrl, absToken, libraryId);
  console.log(`Loaded ${audiobooks.length} in-progress/finished items from ABS`);

  let ebooks: AbsBookSync[] = [];
  try {
    const hylla = hyllaSettingsFrom(process.env);
    if (hylla) {
      ebooks = await readHyllaSyncData(absUrl, absToken, hylla);
      console.log(`Loaded ${ebooks.length} ebook positions from Hylla: ${hylla.url}`);
    }
  } catch (err) {
    // The audiobooks still sync, and the next run picks the ebooks up.
    console.error(`  ✗ Could not read ebook positions: ${extractErrorMessage(err)}`);
    exitCode = 1;
  }

  const { kept: absBooks, skipped: excludedAbs } = partitionExcluded(
    [...audiobooks, ...ebooks],
    (b) => b.absLibraryItemId,
    EXCLUDED_ABS_ITEM_IDS,
  );
  for (const b of excludedAbs) {
    console.log(`EXCLUDED (sync-exclusions.ts): ${b.title} [abs ${b.absLibraryItemId}]`);
  }

  console.log(`Syncing for user: ${user.email}`);
  console.log(`\n=== ABS Sync — ${apply ? "APPLYING" : "DRY RUN"} ===\n`);

  // Before the progress, so that a book created here gets its status and progress in the same run.
  let catalogErrors: string[] = [];
  try {
    catalogErrors = await syncCatalog(absUrl, absToken, user.id, apply);
  } catch (err) {
    // The progress of the books already in Bookshelf still syncs.
    console.error(`  ✗ Could not sync the books themselves: ${extractErrorMessage(err)}`);
    exitCode = 1;
  }

  const bookshelfBooks = await prisma.book.findMany({
    where: { userId: user.id },
    select: {
      id: true,
      title: true,
      author: true,
      status: true,
      progress: true,
      startedAt: true,
      finishedAt: true,
      resetAt: true,
      absProgress: true,
      isbn: true,
      absItemId: true,
      // The latest Abandonment and Restart gate stale source signals, like resetAt (ADR 0006).
      readingProgresses: HISTORY_MARKER_DATES_QUERY,
    },
  });
  console.log(`Loaded ${bookshelfBooks.length} books from bookshelf`);

  const results = computeAbsResults(
    absBooks,
    bookshelfBooks.map(({ readingProgresses, ...b }) => ({
      ...b,
      abandonedAt: latestAbandonmentDate(readingProgresses),
      restartedAt: latestRestartDate(readingProgresses),
    })),
  );
  printResults(results, apply);

  if (apply) {
    const { statusErrors, progressErrors, positionErrors } = await applyAbsResults(prisma, results, user.id);

    printApplySummary(results, statusErrors, progressErrors);

    const allErrors = [...catalogErrors, ...statusErrors, ...progressErrors, ...positionErrors];
    if (allErrors.length > 0) {
      console.log(`\n=== Errors (${allErrors.length}) ===`);
      for (const msg of allErrors) console.error(`  ✗ ${msg}`);
      exitCode = 1;
    }
  }

  if (exitCode !== 0) process.exit(exitCode);
}

main()
  .catch(exitOnError)
  .finally(() => prisma.$disconnect());
