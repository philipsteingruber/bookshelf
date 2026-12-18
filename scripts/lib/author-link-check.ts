import { parseAuthorString } from "@/lib/book";

export interface BookAuthorLinkState {
  id: number;
  title: string;
  author: string;
  linkedAuthors: { name: string; order: number }[];
}

export interface AuthorLinkIssue {
  bookId: number;
  title: string;
  author: string;
  kind: "missing" | "mismatch";
  expected: string[];
  linked: string[];
}

export function findAuthorLinkIssues(books: BookAuthorLinkState[]): AuthorLinkIssue[] {
  const issues: AuthorLinkIssue[] = [];
  for (const book of books) {
    const expected = parseAuthorString(book.author);
    const linked = [...book.linkedAuthors].sort((a, b) => a.order - b.order).map((link) => link.name);
    if (sameNamesInOrder(expected, linked)) continue;
    const kind = linked.length === 0 ? "missing" : "mismatch";
    issues.push({ bookId: book.id, title: book.title, author: book.author, kind, expected, linked });
  }
  return issues;
}

export interface BackfillBookAuthorsOptions {
  books: (BookAuthorLinkState & { userId: string })[];
  apply: boolean;
  log: (line: string) => void;
  logError: (line: string) => void;
  /** Relinks one book to `authors` and rewrites its cached author strings, atomically. */
  relinkBook: (book: { bookId: number; userId: string; authors: string[] }) => Promise<void>;
}

/**
 * Lists every book whose BookAuthor links don't match its author string and, when `apply` is set, relinks
 * each one. Writes nothing in a dry run. Prints a `MAINTENANCE_RESULT` line for the maintenance runner.
 * Returns how many relinks failed, so the caller can exit non-zero.
 */
export async function backfillBookAuthors(options: BackfillBookAuthorsOptions): Promise<number> {
  const { books, apply, log, logError, relinkBook } = options;
  const userIdByBookId = new Map(books.map((book) => [book.id, book.userId]));
  const issues = findAuthorLinkIssues(books);

  if (issues.length === 0) {
    log("All books have BookAuthor links matching their author string.");
    log("MAINTENANCE_RESULT: changes=0");
    return 0;
  }

  const missing = issues.filter((issue) => issue.kind === "missing").length;
  log(`\n=== BookAuthor Link Backfill — ${apply ? "APPLYING" : "DRY RUN"} ===\n`);
  log(`Found ${issues.length} book(s): ${missing} missing links, ${issues.length - missing} mismatched:\n`);
  for (const issue of issues) {
    log(`  • [${issue.bookId}] ${issue.title} — ${issue.kind}`);
    log(`    author string: ${JSON.stringify(issue.expected)}`);
    log(`    linked:        ${JSON.stringify(issue.linked)}`);
  }

  if (!apply) {
    log("\nRun with --apply to write changes.");
    log(`MAINTENANCE_RESULT: changes=${issues.length}`);
    return 0;
  }

  let succeeded = 0;
  let failed = 0;
  for (const issue of issues) {
    try {
      const userId = userIdByBookId.get(issue.bookId);
      if (!userId) throw new Error("no user found");
      await relinkBook({ bookId: issue.bookId, userId, authors: issue.expected });
      succeeded++;
    } catch (err) {
      logError(
        `  ✗ Failed to relink [${issue.bookId}] "${issue.title}": ${err instanceof Error ? err.message : String(err)}`,
      );
      failed++;
    }
  }

  log(`\nDone. ${succeeded} relinked, ${failed} failed.`);
  return failed;
}

function sameNamesInOrder(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((name, i) => name === b[i]);
}
