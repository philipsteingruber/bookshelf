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

function sameNamesInOrder(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((name, i) => name === b[i]);
}
