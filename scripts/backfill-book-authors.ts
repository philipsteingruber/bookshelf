import "dotenv/config";

import { parseArgs } from "node:util";

import { computeAuthorFields, syncBookAuthors } from "@/lib/book";
import prisma from "@/lib/prisma";

import { backfillBookAuthors } from "./lib/author-link-check";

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

  await backfillBookAuthors({
    books: books.map((book) => ({
      id: book.id,
      title: book.title,
      author: book.author,
      userId: book.userId,
      linkedAuthors: book.authors.map((link) => ({ name: link.author.name, order: link.order })),
    })),
    apply: values.apply ?? false,
    log: (line) => console.log(line),
    logError: (line) => console.error(line),
    relinkBook: async ({ bookId, userId, authors }) => {
      await prisma.$transaction(async (tx) => {
        const { author, authorSort } = computeAuthorFields(authors);
        await tx.book.update({ where: { id: bookId }, data: { author, authorSort } });
        await syncBookAuthors(tx, authors, bookId, userId);
      });
    },
  });
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
