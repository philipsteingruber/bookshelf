import "dotenv/config";

import { parseArgs } from "node:util";

import { computeAuthorFields, syncBookAuthors } from "@/lib/book";
import prisma from "@/lib/prisma";

import { findAuthorLinkIssues } from "./lib/author-link-check";

// One-off check for Year in Review's Top Author stat: every book's BookAuthor
// links must match its `author` display string (split with the same
// parseAuthorString rule the UI, imports and sync use). Dry run by default;
// --apply relinks each flagged book via syncBookAuthors and rewrites the
// cached author/authorSort strings via computeAuthorFields, in one
// transaction per book, exactly as a book edit in the UI would.
async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { apply: { type: "boolean", default: false } },
  });
  const apply = values.apply ?? false;

  const books = await prisma.book.findMany({
    select: {
      id: true,
      title: true,
      author: true,
      userId: true,
      authors: { select: { order: true, author: { select: { name: true } } } },
    },
    orderBy: { id: "asc" },
  });

  const userIdByBookId = new Map(books.map((b) => [b.id, b.userId]));
  const issues = findAuthorLinkIssues(
    books.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      linkedAuthors: b.authors.map((link) => ({ name: link.author.name, order: link.order })),
    })),
  );

  if (issues.length === 0) {
    console.log("All books have BookAuthor links matching their author string.");
    console.log("MAINTENANCE_RESULT: changes=0");
    return;
  }

  const mode = apply ? "APPLYING" : "DRY RUN";
  const missing = issues.filter((issue) => issue.kind === "missing").length;
  console.log(`\n=== BookAuthor Link Backfill — ${mode} ===\n`);
  console.log(`Found ${issues.length} book(s): ${missing} missing links, ${issues.length - missing} mismatched:\n`);

  for (const issue of issues) {
    console.log(`  • [${issue.bookId}] ${issue.title} — ${issue.kind}`);
    console.log(`    author string: ${JSON.stringify(issue.expected)}`);
    console.log(`    linked:        ${JSON.stringify(issue.linked)}`);
  }

  if (!apply) {
    console.log("\nRun with --apply to write changes.");
    console.log(`MAINTENANCE_RESULT: changes=${issues.length}`);
    return;
  }

  let succeeded = 0;
  let failed = 0;

  for (const issue of issues) {
    const userId = userIdByBookId.get(issue.bookId);
    if (!userId) {
      console.error(`  ✗ No user found for [${issue.bookId}] "${issue.title}"`);
      failed++;
      continue;
    }
    try {
      await prisma.$transaction(async (tx) => {
        const { author, authorSort } = computeAuthorFields(issue.expected);
        await tx.book.update({ where: { id: issue.bookId }, data: { author, authorSort } });
        await syncBookAuthors(tx, issue.expected, issue.bookId, userId);
      });
      succeeded++;
    } catch (err) {
      console.error(
        `  ✗ Failed to relink [${issue.bookId}] "${issue.title}": ${err instanceof Error ? err.message : String(err)}`,
      );
      failed++;
    }
  }

  console.log(`\nDone. ${succeeded} relinked, ${failed} failed.`);
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
