import type { ReadStatus } from "@/generated/prisma/enums";

import { hasAbandonmentAtDnfAt } from "./abandonment-backfill";

/**
 * Dry-run listing for #116: which books lose an abandonment date when the `Book.dnfAt` column is dropped,
 * because no Abandonment entry (ADR 0006) records it.
 */
export interface DnfAtRow {
  id: number;
  title: string;
  status: ReadStatus;
  dnfAt: Date;
  /** The dates of the book's Abandonment entries. */
  abandonmentDates: Date[];
}

/** Books, whatever their status now, whose dnfAt isn't the date of one of their Abandonment entries. */
export function selectDnfAtWithoutAbandonment(rows: DnfAtRow[]): DnfAtRow[] {
  return rows.filter((row) => !hasAbandonmentAtDnfAt(row));
}

export function formatDnfAtListing(rows: DnfAtRow[]): string[] {
  return rows.map((row) => `[${row.id}] ${row.title} | status: ${row.status} | dnfAt: ${row.dnfAt.toISOString()}`);
}
