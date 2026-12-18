import "dotenv/config";

import { parseArgs } from "node:util";

import prisma from "@/lib/prisma";
import { abandonmentEntry } from "@/lib/reading/abandonment";
import { RESET_ERASED_WHERE } from "@/lib/reading/progress-kind";

import { removeFromConcordanceAllowlist } from "./lib/concordance-allowlist";
import { exitOnError } from "./lib/script-exit";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const parseTitleList = (raw: string | undefined): string[] =>
  (raw ?? "")
    .split(",")
    .map((title) => title.trim())
    .filter((title) => title.length > 0);

const markAbandonedBooks = async (): Promise<void> => {
  const { values } = parseArgs({
    options: {
      apply: { type: "boolean", default: false },
      days: { type: "string", default: "7" },
      "reset-below": { type: "string", default: "5" },
      only: { type: "string" },
      exclude: { type: "string" },
    },
  });
  const apply = values.apply ?? false;
  const thresholdDays = Number(values.days);
  const resetBelowPercent = Number(values["reset-below"]);
  const onlyTitles = parseTitleList(values.only);
  const excludeTitles = parseTitleList(values.exclude);

  if (onlyTitles.length > 0 && excludeTitles.length > 0) {
    console.error("Error: --only and --exclude are mutually exclusive. Pass one or the other, not both.");
    process.exitCode = 1;
    return;
  }

  console.log("=== Marking Abandoned Books (DNF / Reset) ===");
  console.log(
    `Mode: ${apply ? "APPLY" : "DRY RUN (use --apply to update statuses)"}  |  Threshold: ${thresholdDays} day(s) without progress  |  Reset below: ${resetBelowPercent}% progress\n`,
  );
  if (onlyTitles.length > 0) console.log(`Restricting to --only: ${onlyTitles.join(", ")}\n`);
  if (excludeTitles.length > 0) console.log(`Skipping via --exclude: ${excludeTitles.join(", ")}\n`);

  const readingBooks = await prisma.book.findMany({
    where: { status: "READING" },
    select: {
      id: true,
      title: true,
      author: true,
      startedAt: true,
      createdAt: true,
      progress: true,
      calibreId: true,
      userId: true,
    },
  });

  console.log(`Found ${readingBooks.length} book(s) currently marked READING\n`);

  const now = Date.now();
  const candidates: {
    id: number;
    title: string;
    author: string;
    daysStale: number;
    userId: string;
    progress: number;
    calibreId: number | null;
    action: "dnf" | "reset";
  }[] = [];

  for (const book of readingBooks) {
    const latestProgress = await prisma.readingProgress.findFirst({
      where: { bookId: book.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });

    // startedAt is set whenever a book enters READING (UI and both sync
    // scripts), so it's a valid baseline even if no progress was ever logged.
    // createdAt is the final fallback and is never null.
    const lastActivity = [book.startedAt, latestProgress?.createdAt, book.createdAt]
      .filter((date): date is Date => date !== null && date !== undefined)
      .reduce((latest, date) => (date > latest ? date : latest));

    const daysStale = (now - lastActivity.getTime()) / MS_PER_DAY;

    if (daysStale > thresholdDays) {
      candidates.push({
        id: book.id,
        title: book.title,
        author: book.author,
        daysStale: Math.floor(daysStale),
        userId: book.userId,
        progress: book.progress,
        calibreId: book.calibreId,
        action: book.progress < resetBelowPercent ? "reset" : "dnf",
      });
    }
  }

  if (candidates.length === 0) {
    console.log("No abandoned books found.");
    if (!apply) console.log("MAINTENANCE_RESULT: changes=0 (dnf=0, reset=0)");
    return;
  }

  console.log(`Found ${candidates.length} abandoned book(s):\n`);
  for (const candidate of candidates) {
    const actionLabel = candidate.action === "reset" ? "reset to TO_READ" : "DNF";
    console.log(
      `  • ${candidate.title} by ${candidate.author} — ${candidate.daysStale} day(s) since last progress, ${candidate.progress}% progress → ${actionLabel}`,
    );
  }

  // --only/--exclude narrow which of the detected candidates actually get
  // touched below, but the staleness scan above always runs unfiltered —
  // that keeps "is this book actually stale" as the source of truth and
  // these flags as a pure subset selector on top of it.
  let targets = candidates;
  if (onlyTitles.length > 0) {
    targets = candidates.filter((candidate) => onlyTitles.includes(candidate.title));
    const unmatched = onlyTitles.filter((title) => !candidates.some((candidate) => candidate.title === title));
    if (unmatched.length > 0) {
      console.log(
        `\nNote: --only title(s) not found among detected candidates (not stale, not READING, or typo'd): ${unmatched.join(", ")}`,
      );
    }
  } else if (excludeTitles.length > 0) {
    targets = candidates.filter((candidate) => !excludeTitles.includes(candidate.title));
    const unmatched = excludeTitles.filter((title) => !candidates.some((candidate) => candidate.title === title));
    if (unmatched.length > 0) {
      console.log(
        `\nNote: --exclude title(s) not found among detected candidates (nothing to skip, or typo'd): ${unmatched.join(", ")}`,
      );
    }
  }

  if (targets.length === 0) {
    console.log("\nNo books left to act on after applying --only/--exclude.");
    if (!apply) console.log("MAINTENANCE_RESULT: changes=0 (dnf=0, reset=0)");
    return;
  }

  const dnfTargets = targets.filter((candidate) => candidate.action === "dnf");
  const resetTargets = targets.filter((candidate) => candidate.action === "reset");

  if (apply) {
    if (dnfTargets.length > 0) {
      // Every target is READING, so each one is newly abandoned: it gets an Abandonment entry carrying its
      // progress, dated to this run because there is no earlier abandonment date to use (ADR 0006).
      const markedAt = new Date();
      await prisma.$transaction([
        prisma.readingProgress.createMany({
          data: dnfTargets.map((candidate) => abandonmentEntry(candidate, markedAt)),
        }),
        prisma.book.updateMany({
          where: { id: { in: dnfTargets.map((candidate) => candidate.id) } },
          data: { status: "DNF" },
        }),
      ]);
    }
    if (resetTargets.length > 0) {
      const resetIds = resetTargets.map((candidate) => candidate.id);
      // Mirrors updateReadingStatus's TO_READ branch in src/trpc/routers/book.ts
      // exactly: wipe all logged progress and Restarts (Abandonments stay in
      // their years, ADR 0006) and clear the READING-specific timestamps, so a
      // barely-started book goes back to looking untouched rather than sitting
      // as a negative DNF signal for the recommendation engine (see
      // docs/kb/bookshelf.md's "Known accepted tradeoff").
      await prisma.$transaction([
        prisma.readingProgress.deleteMany({ where: { bookId: { in: resetIds }, ...RESET_ERASED_WHERE } }),
        prisma.book.updateMany({
          where: { id: { in: resetIds } },
          data: { status: "TO_READ", progress: 0, startedAt: null, finishedAt: null, resetAt: new Date() },
        }),
      ]);
    }
    console.log(`\nUpdated ${dnfTargets.length} book(s) to DNF, reset ${resetTargets.length} book(s) to TO_READ.`);
    // Both outcomes leave the book not READING, so Concordance (the CWA/ABS
    // position sync) must stop writing it. Its sync would prune it after 24h
    // anyway; this makes it immediate. A FAILED line here deliberately does not
    // fail the run: the DB changes are already applied and Concordance catches up.
    for (const line of removeFromConcordanceAllowlist(targets.map((candidate) => candidate.calibreId))) {
      console.log(line);
    }
  } else {
    console.log("\nDry run complete. Run with --apply to apply those changes.");
    console.log(
      `MAINTENANCE_RESULT: changes=${targets.length} (dnf=${dnfTargets.length}, reset=${resetTargets.length})`,
    );
  }
};

markAbandonedBooks()
  .catch(exitOnError)
  .finally(() => prisma.$disconnect());
