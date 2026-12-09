/**
 * Dry-run listing for ADR 0002 (#33): which books lose reread data when the
 * `previousFinishedAt` and `rereadAt` columns are dropped from `Book`.
 */
export interface RereadColumnsRow {
  id: number;
  title: string;
  finishedAt: Date | null;
  previousFinishedAt: Date[];
  rereadAt: Date | null;
}

export function selectBooksLosingRereadData(rows: RereadColumnsRow[]): RereadColumnsRow[] {
  return rows.filter((row) => row.previousFinishedAt.length > 0 || row.rereadAt !== null);
}

const formatDate = (date: Date | null): string => (date ? date.toISOString().slice(0, 10) : "none");

export function formatRereadListing(rows: RereadColumnsRow[]): string[] {
  return rows.map((row) => {
    const previous = row.previousFinishedAt.length > 0 ? row.previousFinishedAt.map(formatDate).join(", ") : "none";
    return `[${row.id}] ${row.title} | finishedAt: ${formatDate(row.finishedAt)} | previousFinishedAt: ${previous} | rereadAt: ${formatDate(row.rereadAt)}`;
  });
}
