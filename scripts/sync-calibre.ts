import "dotenv/config";

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { put } from "@vercel/blob";

import type { ReadStatus } from "@/generated/prisma/enums";
import {
  cleanupOrphanedSeries,
  computeAuthorFields,
  createTitleSort,
  estimateKepubPageCount,
  syncBookAuthors,
  syncBookGenres,
  upsertSeries,
} from "@/lib/book";
import prisma from "@/lib/prisma";
import { abandonmentEntry } from "@/lib/reading/abandonment";
import { HISTORY_MARKER_DATES_QUERY, latestAbandonmentDate, latestRestartDate } from "@/lib/reading/progress-kind";

import { DEFAULT_CALIBRE_DB, DEFAULT_CWA_DB, extractErrorMessage } from "./lib/calibre-constants";
import { readCalibreSyncData, type CalibreBookSync } from "./lib/calibre-sync-reader";
import { EXCLUDED_CALIBRE_IDS, partitionExcluded } from "./lib/sync-exclusions";
import { toGenreNames } from "./lib/genre-allowlist";
import {
  computeResults,
  newBookHistory,
  bookIdsToClearSeriesIndex,
  type BookUpdate,
  type GenreUpdate,
  type MetadataUpdate,
  type ProgressUpdate,
  type RatingUpdate,
  type SyncResults,
} from "./lib/calibre-sync-results";
import { exitOnError } from "./lib/script-exit";
import { makeScriptParser } from "./lib/script-parser";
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

function printResults(results: SyncResults, apply: boolean, pageCountMap: Map<number, number>): void {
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
    console.log(`    Status: ${derived}${pct}${pages}${started}${genreSuffix}`);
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
    console.log("\nRun with --apply to write changes.");
  }
}

function printApplySummary(
  results: SyncResults,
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

async function applyCreates(
  toCreate: CalibreBookSync[],
  userId: string,
  pageCountMap: Map<number, number>,
  syncedAt: Date,
): Promise<string[]> {
  const errors: string[] = [];
  for (const b of toCreate) {
    try {
      const coverUrl = await uploadCover(b.coverPath);
      const seriesId = b.seriesName ? await upsertSeries(prisma, b.seriesName, userId) : null;
      const derived = deriveStatus(b.readStatus, b.readPercent, b.dnf, b.isReadNext);
      const initialProgress = b.readPercent ?? 0;

      const authorNames = b.authors.map((a) => a.name);
      const { author, authorSort } = computeAuthorFields(authorNames);

      await prisma.$transaction(async (tx) => {
        const created = await tx.book.create({
          data: {
            title: b.title,
            titleSort: createTitleSort(b.title),
            author,
            authorSort,
            seriesId,
            seriesIndex: b.seriesIndex,
            isbn: b.isbn,
            calibreId: b.calibreId,
            publishedYear: b.publishedYear,
            summary: b.summary,
            coverUrl,
            pageCount: pageCountMap.get(b.calibreId) ?? null,
            status: derived,
            progress: initialProgress,
            startedAt: b.datestarted,
            finishedAt: derived === "READ" ? new Date() : null,
            rating: b.rating !== null ? b.rating / 2 : null,
            userId,
          },
        });

        await syncBookAuthors(tx, authorNames, created.id, userId);
        await syncBookGenres(tx, toGenreNames(b.tags), created.id, userId);

        // Without a progress entry an imported in-progress/finished book would be
        // invisible to the ReadingProgress-derived stats; a DNF one also gets its
        // Abandonment entry. Created one by one to keep their order.
        for (const entry of newBookHistory(
          { id: created.id, userId, status: derived, progress: initialProgress },
          syncedAt,
        )) {
          await tx.readingProgress.create({ data: entry });
        }
      });
    } catch (err) {
      const prismaErr = err as { code?: string; meta?: { target?: string | string[] } };
      const target = prismaErr.meta?.target;
      const targetStr = Array.isArray(target) ? target.join(",") : (target ?? "");
      const isSeriesConflict =
        prismaErr.code === "P2002" && targetStr.includes("seriesId") && targetStr.includes("seriesIndex");

      errors.push(
        isSeriesConflict
          ? `Series conflict: "${b.title}" — another book in "${b.seriesName}" already has index ${b.seriesIndex}. Fix the series index in Calibre and rerun.`
          : `Failed to create "${b.title}": ${extractErrorMessage(err)}`,
      );
    }
  }
  return errors;
}

async function applyBookUpdates(bookUpdates: BookUpdate[], userId: string, abandonedAt: Date): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newStatus, newStartedAt, newFinishedAt, recordAbandonment } of bookUpdates) {
    try {
      const data: { status?: ReadStatus; startedAt?: Date; finishedAt?: Date } = {};
      if (newStatus !== null) data.status = newStatus;
      if (newStartedAt !== null) data.startedAt = newStartedAt;
      if (newFinishedAt !== null) data.finishedAt = newFinishedAt;

      // Leaving DNF never deletes the book's Abandonment entries (ADR 0006); only marking it DNF adds one, carrying
      // the book's progress as written.
      await prisma.$transaction(async (tx) => {
        const updated = await tx.book.update({ where: { id: bookshelfBook.id }, data });
        if (recordAbandonment) {
          await tx.readingProgress.create({
            data: abandonmentEntry({ id: updated.id, userId, progress: updated.progress }, abandonedAt),
          });
        }
      });
    } catch (err) {
      errors.push(`Failed to update "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}

async function applyMetadataUpdates(metadataUpdates: MetadataUpdate[], userId: string): Promise<string[]> {
  const errors: string[] = [];
  // Cleared in its own statement, not one transaction with the writes below,
  // so one bad book can't block every other book's metadata update. A cleared
  // book whose write then fails keeps a null number until the next sync, which
  // still finds it by Calibre id or ISBN (a row matched only by composite key
  // already has Calibre's series and number, so it is never cleared).
  const clearIds = bookIdsToClearSeriesIndex(metadataUpdates);
  if (clearIds.length > 0) {
    try {
      await prisma.book.updateMany({ where: { id: { in: clearIds } }, data: { seriesIndex: null } });
    } catch (err) {
      // Not fatal: the per-book writes below still run, and any that collide
      // are reported and retried on the next sync. Throwing here would skip
      // the rating, genre and progress updates that follow.
      errors.push(`Failed to clear series numbers before renumbering: ${extractErrorMessage(err)}`);
    }
  }
  for (const {
    calibreBook,
    bookshelfBook,
    newTitle,
    newAuthor,
    newIsbn,
    newPublishedYear,
    newSummary,
    newCalibreId,
    newSeries,
  } of metadataUpdates) {
    try {
      const data: {
        title?: string;
        titleSort?: string;
        author?: string;
        authorSort?: string;
        isbn?: string;
        calibreId?: number;
        publishedYear?: number;
        summary?: string;
        seriesId?: string | null;
        seriesIndex?: number | null;
      } = {};
      if (newTitle !== null) {
        data.title = newTitle;
        data.titleSort = createTitleSort(newTitle);
      }
      if (newAuthor !== null) {
        const authorNames = calibreBook.authors.map((a) => a.name);
        const fields = computeAuthorFields(authorNames);
        data.author = fields.author;
        data.authorSort = fields.authorSort;
      }
      if (newIsbn !== null) data.isbn = newIsbn;
      if (newCalibreId !== null) data.calibreId = newCalibreId;
      if (newPublishedYear !== null) data.publishedYear = newPublishedYear;
      if (newSummary !== null) data.summary = newSummary;

      const oldSeriesId = bookshelfBook.series?.id ?? null;

      await prisma.$transaction(async (tx) => {
        // Resolved inside the transaction so the upsert and the book write
        // that references its id can't drift apart under a concurrent run.
        if (newSeries !== null) {
          data.seriesId = newSeries.name ? await upsertSeries(tx, newSeries.name, userId) : null;
          data.seriesIndex = newSeries.index;
        }

        await tx.book.update({ where: { id: bookshelfBook.id }, data });
        if (newAuthor !== null) {
          await syncBookAuthors(
            tx,
            calibreBook.authors.map((a) => a.name),
            bookshelfBook.id,
            userId,
          );
        }
        if (newSeries !== null && oldSeriesId !== null && oldSeriesId !== data.seriesId) {
          await cleanupOrphanedSeries(tx, oldSeriesId);
        }
      });
    } catch (err) {
      errors.push(`Failed to update metadata for "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}

async function applyRatingUpdates(ratingUpdates: RatingUpdate[]): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newRating } of ratingUpdates) {
    try {
      await prisma.book.update({ where: { id: bookshelfBook.id }, data: { rating: newRating } });
    } catch (err) {
      errors.push(`Failed to update rating for "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}

// Replaces Genre links only; privacyMode is never touched by the sync (ADR 0003).
async function applyGenreUpdates(genreUpdates: GenreUpdate[], userId: string): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newGenres } of genreUpdates) {
    try {
      await prisma.$transaction(async (tx) => {
        await syncBookGenres(tx, newGenres, bookshelfBook.id, userId);
      });
    } catch (err) {
      errors.push(`Failed to update genres for "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}

async function applyProgressUpdates(progressUpdates: ProgressUpdate[], userId: string): Promise<string[]> {
  const errors: string[] = [];
  for (const { bookshelfBook, newProgress } of progressUpdates) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.readingProgress.create({
          data: {
            userId,
            bookId: bookshelfBook.id,
            progress: newProgress,
          },
        });
        await tx.book.update({
          where: { id: bookshelfBook.id },
          data: { progress: newProgress },
        });
      });
    } catch (err) {
      errors.push(`Failed to log progress for "${bookshelfBook.title}": ${extractErrorMessage(err)}`);
    }
  }
  return errors;
}

// ─── Entry point ──────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      apply: { type: "boolean", default: false },
      "calibre-db": { type: "string", default: DEFAULT_CALIBRE_DB },
      "cwa-db": { type: "string", default: DEFAULT_CWA_DB },
      "user-email": { type: "string" },
    },
  });

  const apply = values.apply ?? false;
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
    const { kept: calibreBooks, skipped: excludedCalibre } = partitionExcluded(
      readCalibreSyncData(calibreDbPath, cwaDbPath),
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
        // The latest Abandonment and Restart gate stale source signals, like resetAt (ADR 0006).
        readingProgresses: HISTORY_MARKER_DATES_QUERY,
        series: { select: { id: true, name: true } },
        seriesIndex: true,
        isbn: true,
        calibreId: true,
        publishedYear: true,
        summary: true,
        rating: true,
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
      })),
    );
    const pageCountMap = await computePageCounts(results.toCreate);
    printResults(results, apply, pageCountMap);

    if (apply) {
      // Calibre has no DNF date, so a book this run marks DNF is dated to the run (ADR 0006).
      const syncedAt = new Date();
      const createErrors = await applyCreates(results.toCreate, user.id, pageCountMap, syncedAt);
      // Progress before status changes keeps the history in reading order: a book this run marks DNF after
      // reading further shows its progress row, then the Abandonment that ends that reading, dated after it.
      const progressErrors = await applyProgressUpdates(results.progressUpdates, user.id);
      const updateErrors = await applyBookUpdates(results.bookUpdates, user.id, new Date());
      const metadataErrors = await applyMetadataUpdates(results.metadataUpdates, user.id);
      const ratingErrors = await applyRatingUpdates(results.ratingUpdates);
      const genreErrors = await applyGenreUpdates(results.genreUpdates, user.id);

      printApplySummary(results, createErrors, updateErrors, metadataErrors, ratingErrors, genreErrors, progressErrors);

      const allErrors = [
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
