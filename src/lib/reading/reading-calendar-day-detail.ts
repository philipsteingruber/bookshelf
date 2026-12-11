import { format, parseISO } from "date-fns";

import type { ReadingCalendarDayBook } from "./reading-calendar";

export interface ReadingCalendarDayDetailInput {
  /** YYYY-MM-DD in the reader's timezone. */
  date: string;
  /** The day's reading, or null when nothing was read on it. */
  day: { pages: number; books: ReadingCalendarDayBook[] } | null;
  /** Whether the day is still to come this year. */
  isFuture: boolean;
}

/** What a Reading Calendar day shows when hovered or tapped, as display text. */
export interface ReadingCalendarDayDetail {
  /** The day written out, e.g. "Wednesday 4 February 2026". */
  date: string;
  /** The day's Pages Read, or that nothing was read. */
  summary: string;
  /** The books read on the day, most pages first, each with its pages written out. */
  books: { id: number; title: string; pages: string }[];
  /** The same information as one sentence, for the day's accessible label. */
  label: string;
}

const formatPages = (pages: number): string => `${pages.toLocaleString("en-US")} ${pages === 1 ? "page" : "pages"}`;

/** The detail of one Reading Calendar day: its date, Pages Read and the books that contributed. */
export const describeReadingCalendarDay = ({
  date,
  day,
  isFuture,
}: ReadingCalendarDayDetailInput): ReadingCalendarDayDetail => {
  // parseISO reads a bare date as local midnight, so formatting it locally keeps the same calendar day
  const formattedDate = format(parseISO(date), "EEEE d MMMM yyyy");
  const summary = day ? `${formatPages(day.pages)} read` : isFuture ? "No reading yet" : "No reading";
  const books = [...(day?.books ?? [])]
    .sort((a, b) => b.pages - a.pages || a.title.localeCompare(b.title))
    .map(({ id, title, pages }) => ({ id, title, pages: formatPages(pages) }));
  const bookList = books.map(({ title, pages }) => `${title}, ${pages}`).join("; ");

  return {
    date: formattedDate,
    summary,
    books,
    label: `${formattedDate}: ${summary}.${bookList ? ` ${bookList}.` : ""}`,
  };
};
