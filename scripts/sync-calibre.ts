import "dotenv/config";

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { put } from "@vercel/blob";

import { estimateKepubPageCount } from "@/lib/book";
import prisma from "@/lib/prisma";
import { latestAbandonmentDate, latestRestartDate } from "@/lib/reading/progress-kind";

import { DEFAULT_CALIBRE_DB, DEFAULT_CWA_DB } from "./lib/calibre-constants";
import {
  applyBookUpdates,
  applyCreates,
  applyDeletions,
  applyGenreUpdates,
  applyMetadataUpdates,
  applyRatingUpdates,
} from "./lib/calibre-sync-apply";
import { readCalibreSyncData, type CalibreBookSync } from "./lib/calibre-sync-reader";
import { EXCLUDED_CALIBRE_IDS, partitionExcluded } from "./lib/sync-exclusions";
import { toGenreNames } from "./lib/genre-allowlist";
import {
  computeResults,
  findDeletions,
  type BookshelfBook,
  type Deletions,
  type SyncResults,
} from "./lib/calibre-sync-results";
import { exitOnError } from "./lib/script-exit";
import { makeScriptParser } from "./lib/script-parser";
import { applyProgressUpdates } from "./lib/sync-apply";
import { deriveStatus } from "./lib/sync-utils";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatBook(title: string, author: string, seriesName: string | null, seriesIndex: number | null): string {
  const series = seriesName !== null && seriesIndex !== null ? ` [${seriesName} #${seriesIndex}]` : "";
  return `${title} — ${author}${series}`;
}

// ─── Page count ───────────────────────────────────────────────────────────────

async function computePageCounts(books: CalibreBookSync[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (books.length === 0) return map;

  const parser = makeScriptParser();
  for (const b of books) {
    if (!b.bookFilePath || !existsSync(b.bookFilePath)) continue;
    try {
      const buffer = readFileSync(b.bookFilePath);
      map.set(b.calibreId, await estimateKepubPageCount(buffer, parser));
    } catch (err) {
      // Best-effort on purpose: a missing page count is cosmetic, the book still syncs.
      console.warn(
        `  ⚠ Could not estimate page count for "${b.title}": ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return map;
}

// ─── Output ───────────────────────────────────────────────────────────────────

function printResults(
  results: SyncResults,
  deletions: Deletions | null,
  apply: boolean,
  willDelete: boolean,
  pageCountMap: Map<number, number>,
): void {
  const mode = apply ? "APPLYING" : "DRY RUN";
  console.log(`\n=== Calibre Sync — ${mode} ===\n`);

  const createLabel = apply ? "CREATED" : "WOULD CREATE";
  const createdWithProgress = results.toCreate.filter((b) => (b.readPercent ?? 0) > 0).length;
  const createdProgressSuffix = createdWithProgress > 0 ? ` (${createdWithProgress} with progress logged)` : "";
  console.log(`${createLabel} (${results.toCreate.length})${createdProgressSuffix}`);
  for (const b of results.toCreate) {
    const derived = deriveStatus(b.readStatus, b.readPercent, b.dnf, b.isReadNext);
    const pct = b.readPercent ? ` (${b.readPercent}%)` : "";
    const pages = pageCountMap.has(b.calibreId) ? ` | Pages: ${pageCountMap.get(b.calibreId)}` : "";
    const started = b.datestarted ? ` | Started: ${b.datestarted.toISOString().slice(0, 10)}` : "";
    const genres = toGenreNames(b.tags);
    const genreSuffix = genres.length > 0 ? ` | Genres: ${genres.join(", ")}` : "";
    console.log(`  • ${formatBook(b.title, b.author, b.seriesName, b.seriesIndex)}`);
    const steam = b.steamLevel !== null ? ` | Steam Level: ${b.steamLevel}` : "";
    console.log(`    Status: ${derived}${pct}${pages}${started}${genreSuffix}${steam}`);
  }

  const bookUpdatesWithStatus = results.bookUpdates.filter((u) => u.newStatus !== null);
  const updateLabel = apply ? "UPDATED STATUS" : "WOULD UPDATE STATUS";
  console.log(`\n${updateLabel} (${bookUpdatesWithStatus.length})`);
  for (const { calibreBook, bookshelfBook, newStatus, newFinishedAt } of bookUpdatesWithStatus) {
    const finished = newFinishedAt ? ` | Finished: ${newFinishedAt.toISOString().slice(0, 10)}` : "";
    console.log(
      `  • ${formatBook(bookshelfBook.title, bookshelfBook.author, calibreBook.seriesName, calibreBook.seriesIndex)}`,
    );
    console.log(`    ${bookshelfBook.status} → ${newStatus}${finished}`);
  }

  const metadataLabel = apply ? "UPDATED METADATA" : "WOULD UPDATE METADATA";
  const renameCount = results.metadataUpdates.filter((u) => u.newTitle !== null || u.newAuthor !== null).length;
  const renameSuffix = renameCount > 0 ? ` (${renameCount} renames)` : "";
  console.log(`\n${metadataLabel} (${results.metadataUpdates.length})${renameSuffix}`);
  for (const {
    bookshelfBook,
    newTitle,
    newAuthor,
    newIsbn,
    newPublishedYear,
    newSummary,
    newCalibreId,
    newSeries,
    newSteamLevel,
  } of results.metadataUpdates) {
    console.log(`  • ${formatBook(bookshelfBook.title, bookshelfBook.author, null, null)}`);
    if (newTitle !== null) console.log(`    Title: "${bookshelfBook.title}" → "${newTitle}"`);
    if (newAuthor !== null) console.log(`    Author: "${bookshelfBook.author}" → "${newAuthor}"`);
    if (newIsbn !== null) console.log(`    ISBN: ${newIsbn}`);
    if (newPublishedYear !== null) console.log(`    Year: ${newPublishedYear}`);
    if (newSummary !== null) console.log(`    Summary: ${newSummary.slice(0, 80)}…`);
    if (newCalibreId !== null) console.log(`    Calibre id: ${bookshelfBook.calibreId ?? "(none)"} → ${newCalibreId}`);
    if (newSeries !== null) {
      const from = bookshelfBook.series ? `${bookshelfBook.series.name} #${bookshelfBook.seriesIndex}` : "(none)";
      const to = newSeries.name ? `${newSeries.name} #${newSeries.index}` : "(none)";
      console.log(`    Series: ${from} → ${to}`);
    }
    if (newSteamLevel !== null) {
      console.log(`    Steam Level: ${bookshelfBook.steamLevel ?? "(none)"} → ${newSteamLevel.level ?? "(none)"}`);
    }
  }

  const ratingLabel = apply ? "UPDATED RATINGS" : "WOULD UPDATE RATINGS";
  console.log(`\n${ratingLabel} (${results.ratingUpdates.length})`);
  for (const { bookshelfBook, newRating } of results.ratingUpdates) {
    const oldStars = bookshelfBook.rating !== null ? `${bookshelfBook.rating}★` : "unrated";
    console.log(`  • ${formatBook(bookshelfBook.title, bookshelfBook.author, null, null)}`);
    console.log(`    ${oldStars} → ${newRating}★`);
  }

  const genreLabel = apply ? "UPDATED GENRES" : "WOULD UPDATE GENRES";
  console.log(`\n${genreLabel} (${results.genreUpdates.length})`);
  for (const { bookshelfBook, newGenres } of results.genreUpdates) {
    const from = bookshelfBook.genres.length > 0 ? bookshelfBook.genres.join(", ") : "(none)";
    const to = newGenres.length > 0 ? newGenres.join(", ") : "(none)";
    console.log(`  • ${formatBook(bookshelfBook.title, bookshelfBook.author, null, null)}`);
    console.log(`    ${from} → ${to}`);
  }

  const progressLabel = apply ? "LOGGED PROGRESS" : "WOULD LOG PROGRESS";
  console.log(`\n${progressLabel} (${results.progressUpdates.length})`);
  for (const { calibreBook, bookshelfBook, newProgress } of results.progressUpdates) {
    console.log(
      `  • ${formatBook(bookshelfBook.title, bookshelfBook.author, calibreBook.seriesName, calibreBook.seriesIndex)}`,
    );
    console.log(`    ${bookshelfBook.progress}% → ${newProgress}%`);
  }

  if (results.progressSkips.length > 0) {
    console.log(`\nSKIPPED — NO PROGRESS INCREASE (${results.progressSkips.length})`);
    for (const { calibreBook, bookshelfBook } of results.progressSkips) {
      console.log(
        `  • ${formatBook(bookshelfBook.title, bookshelfBook.author, calibreBook.seriesName, calibreBook.seriesIndex)}`,
      );
      console.log(`    Already at ${bookshelfBook.progress}%, Calibre reports ${calibreBook.readPercent}%`);
    }
  }

  console.log(`\nNOT IN CALIBRE (${results.notInCalibre.length})`);
  for (const b of results.notInCalibre) {
    console.log(`  • ${formatBook(b.title, b.author, b.series?.name ?? null, b.seriesIndex)}`);
  }

  if (deletions === null) {
    console.log("\nDeletion skipped: Calibre returned no books.");
  } else {
    const sections: [string, BookshelfBook[]][] = [
      [willDelete ? "DELETED" : "WOULD DELETE", deletions.deletable],
      ["NOT DELETED: has reading history", deletions.blocked],
    ];
    for (const [label, books] of sections) {
      console.log(`\n${label} (${books.length})`);
      for (const b of books) {
        console.log(
          `  • ${formatBook(b.title, b.author, b.series?.name ?? null, b.seriesIndex)} [calibre ${b.calibreId}]`,
        );
      }
    }
  }

  if (!apply) {
    const pad = (n: number): string => String(n).padStart(3);
    const renameCount = results.metadataUpdates.filter((u) => u.newTitle !== null || u.newAuthor !== null).length;
    const renameSuffix = renameCount > 0 ? ` (${renameCount} renames)` : "";
    console.log("\n=== Summary ===");
    console.log(`Would create:         ${pad(results.toCreate.length)}`);
    console.log(`Would update:         ${pad(bookUpdatesWithStatus.length)}`);
    console.log(`Would log:            ${pad(results.progressUpdates.length)}`);
    console.log(`Would update meta:    ${pad(results.metadataUpdates.length)}${renameSuffix}`);
    console.log(`Would update ratings: ${pad(results.ratingUpdates.length)}`);
    console.log(`Would update genres:  ${pad(results.genreUpdates.length)}`);
    if (results.progressSkips.length > 0) {
      console.log(`Skipped (no change):  ${pad(results.progressSkips.length)}`);
    }
    console.log(`Not in Calibre:       ${pad(results.notInCalibre.length)}`);
    console.log(`Would delete:         ${pad(deletions?.deletable.length ?? 0)}`);
    console.log("\nRun with --apply to write changes.");
  }
}

function printApplySummary(
  results: SyncResults,
  deletions: Deletions | null,
  willDelete: boolean,
  deleteErrors: string[],
  createErrors: string[],
  updateErrors: string[],
  metadataErrors: string[],
  ratingErrors: string[],
  genreErrors: string[],
  progressErrors: string[],
): void {
  const pad = (n: number): string => String(n).padStart(3);
  const bookUpdatesWithStatus = results.bookUpdates.filter((u) => u.newStatus !== null);

  const renameCount = results.metadataUpdates.filter((u) => u.newTitle !== null || u.newAuthor !== null).length;
  const renameSuffix = renameCount > 0 ? ` (${renameCount} renames)` : "";
  console.log("\n=== Summary ===");
  console.log(`Created:              ${pad(results.toCreate.length - createErrors.length)}`);
  console.log(`Updated status:       ${pad(bookUpdatesWithStatus.length - updateErrors.length)}`);
  console.log(`Logged progress:      ${pad(results.progressUpdates.length - progressErrors.length)}`);
  console.log(`Updated metadata:     ${pad(results.metadataUpdates.length - metadataErrors.length)}${renameSuffix}`);
  console.log(`Updated ratings:      ${pad(results.ratingUpdates.length - ratingErrors.length)}`);
  console.log(`Updated genres:       ${pad(results.genreUpdates.length - genreErrors.length)}`);
  if (results.progressSkips.length > 0) {
    console.log(`Skipped (no change):  ${pad(results.progressSkips.length)}`);
  }
  console.log(`Not in Calibre:       ${pad(results.notInCalibre.length)}`);
  const deletable = deletions?.deletable.length ?? 0;
  if (willDelete) {
    console.log(`Deleted:              ${pad(deletable - deleteErrors.length)}`);
  } else {
    console.log(`Would delete:         ${pad(deletable)} (pass --delete-missing to delete)`);
  }
}

// ─── Apply ────────────────────────────────────────────────────────────────────

async function uploadCover(coverPath: string | null): Promise<string | null> {
  if (!coverPath || !existsSync(coverPath)) return null;
  try {
    const buffer = readFileSync(coverPath);
    const blob = await put(`covers/${Date.now()}`, buffer, {
      access: "public",
      contentType: "image/jpeg",
      // Root cause of the 2026-08-24 hang (docs/kb/bookshelf.md): this
      // request has no client-side timeout by default, so a stalled network
      // call blocks the entire sync indefinitely instead of failing the way
      // the surrounding try/catch already expects.
      abortSignal: AbortSignal.timeout(30_000),
    });
    return blob.url;
  } catch (err) {
    // Best-effort on purpose: the book is created without a cover rather than the whole sync failing.
    console.error(`  ⚠ Cover upload failed for ${path.basename(path.dirname(coverPath))}:`, err);
    return null;
  }
}

// ─── Entry point ──────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      apply: { type: "boolean", default: false },
      // Deletes unread books whose Calibre book is gone; only together with --apply.
      "delete-missing": { type: "boolean", default: false },
      "calibre-db": { type: "string", default: DEFAULT_CALIBRE_DB },
      "cwa-db": { type: "string", default: DEFAULT_CWA_DB },
      "user-email": { type: "string" },
    },
  });

  const apply = values.apply ?? false;
  const deleteMissing = values["delete-missing"] ?? false;
  const calibreDbPath = (values["calibre-db"] as string | undefined) ?? DEFAULT_CALIBRE_DB;
  const cwaDbPath = (values["cwa-db"] as string | undefined) ?? DEFAULT_CWA_DB;
  const userEmail = (values["user-email"] as string | undefined) ?? process.env.CALIBRE_SYNC_USER_EMAIL;

  if (!userEmail) {
    console.error("Error: No user specified. Set CALIBRE_SYNC_USER_EMAIL in .env or pass --user-email");
    process.exit(1);
  }

  if (!process.env.DATABASE_URL) {
    console.error("Error: DATABASE_URL environment variable is not set");
    process.exit(1);
  }

  if (!existsSync(calibreDbPath)) {
    console.error(`Error: Calibre database not found at "${calibreDbPath}"`);
    process.exit(1);
  }

  if (!existsSync(cwaDbPath)) {
    console.error(`Error: CWA database not found at "${cwaDbPath}"`);
    process.exit(1);
  }

  const user = await prisma.user.findFirst({ where: { email: userEmail } });

  if (!user) {
    console.error(`Error: No bookshelf user found with email "${userEmail}"`);
    process.exit(1);
  }

  let exitCode = 0;
  try {
    console.log(`Reading Calibre library from: ${calibreDbPath}`);
    console.log(`Reading CWA database from: ${cwaDbPath}`);
    const allCalibreBooks = readCalibreSyncData(calibreDbPath, cwaDbPath);
    // Every id in Calibre, sync exclusions included: an excluded book is still in Calibre, so it is never deleted.
    const calibreIds = new Set(allCalibreBooks.map((b) => b.calibreId));
    const { kept: calibreBooks, skipped: excludedCalibre } = partitionExcluded(
      allCalibreBooks,
      (b) => b.calibreId,
      EXCLUDED_CALIBRE_IDS,
    );
    console.log(`Loaded ${calibreBooks.length} books from Calibre`);
    for (const b of excludedCalibre) {
      console.log(`EXCLUDED (sync-exclusions.ts): ${b.title} [calibre ${b.calibreId}]`);
    }

    console.log(`Syncing for user: ${user.email}`);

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
        // The latest Abandonment and Restart gate stale source signals, like resetAt (ADR 0006). Every entry is
        // loaded because any of them can show the book was read, which blocks deleting it.
        readingProgresses: { select: { kind: true, createdAt: true, progress: true } },
        series: { select: { id: true, name: true } },
        seriesIndex: true,
        isbn: true,
        calibreId: true,
        publishedYear: true,
        summary: true,
        rating: true,
        steamLevel: true,
        genres: { select: { name: true } },
      },
    });
    console.log(`Loaded ${bookshelfBooks.length} books from bookshelf`);

    const results = computeResults(
      calibreBooks,
      bookshelfBooks.map(({ readingProgresses, ...b }) => ({
        ...b,
        abandonedAt: latestAbandonmentDate(readingProgresses),
        restartedAt: latestRestartDate(readingProgresses),
        genres: b.genres.map((g) => g.name),
        readingEntries: readingProgresses.map(({ kind, progress }) => ({ kind, progress })),
      })),
    );
    const deletions = findDeletions(results.notInCalibre, calibreIds);
    const willDelete = apply && deleteMissing && deletions !== null;
    const pageCountMap = await computePageCounts(results.toCreate);
    printResults(results, deletions, apply, willDelete, pageCountMap);

    if (apply) {
      // Deletions first: an orphan's series slot or ISBN is then free before the re-imported book claims it below.
      const deleteErrors = willDelete ? await applyDeletions(prisma, deletions.deletable) : [];
      // Calibre has no DNF date, so a book this run marks DNF is dated to the run (ADR 0006).
      const syncedAt = new Date();
      const createErrors = await applyCreates(prisma, results.toCreate, user.id, pageCountMap, syncedAt, uploadCover);
      // Progress before status changes keeps the history in reading order: a book this run marks DNF after
      // reading further shows its progress row, then the Abandonment that ends that reading, dated after it.
      const progressErrors = await applyProgressUpdates(prisma, results.progressUpdates, user.id);
      const updateErrors = await applyBookUpdates(prisma, results.bookUpdates, user.id, new Date());
      const metadataErrors = await applyMetadataUpdates(prisma, results.metadataUpdates, user.id);
      const ratingErrors = await applyRatingUpdates(prisma, results.ratingUpdates);
      const genreErrors = await applyGenreUpdates(prisma, results.genreUpdates, user.id);

      printApplySummary(
        results,
        deletions,
        willDelete,
        deleteErrors,
        createErrors,
        updateErrors,
        metadataErrors,
        ratingErrors,
        genreErrors,
        progressErrors,
      );

      const allErrors = [
        ...deleteErrors,
        ...createErrors,
        ...updateErrors,
        ...metadataErrors,
        ...ratingErrors,
        ...genreErrors,
        ...progressErrors,
      ];
      if (allErrors.length > 0) {
        console.log(`\n=== Errors (${allErrors.length}) ===`);
        for (const msg of allErrors) {
          console.error(`  ✗ ${msg}`);
        }
        exitCode = 1;
      }
    }
  } finally {
    await prisma.$disconnect();
  }

  if (exitCode !== 0) process.exit(exitCode);
}

main()
  .catch(exitOnError)
  .finally(() => prisma.$disconnect());
