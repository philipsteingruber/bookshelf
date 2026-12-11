const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_MS = 24 * 60 * 60 * 1000;

/** The weeks of a year as laid out on a Reading Calendar. */
export interface ReadingCalendarWeeks {
  /** Monday-first weeks of seven date keys (YYYY-MM-DD); days outside the year are null. */
  weeks: (string | null)[][];
  /** Each month's label and the index of the week holding its first day. */
  months: { label: string; weekIndex: number }[];
}

/** Monday = 0 … Sunday = 6. */
const mondayFirstWeekday = (date: Date): number => (date.getUTCDay() + 6) % 7;

/**
 * Lays a calendar year out as Monday-first weeks. Pure calendar arithmetic on date keys: the reader's
 * timezone only matters for which day reading lands on, which the caller has already decided.
 * A year spans 53 weeks, or 54 when a leap year starts on a Sunday.
 */
export const buildReadingCalendarWeeks = (year: number): ReadingCalendarWeeks => {
  const first = new Date(Date.UTC(year, 0, 1));
  const dayCount = (Date.UTC(year + 1, 0, 1) - first.getTime()) / DAY_MS;
  const offset = mondayFirstWeekday(first);

  const weeks: (string | null)[][] = [];
  const months: ReadingCalendarWeeks["months"] = [];

  for (let slot = 0; slot < offset + dayCount; slot++) {
    const weekIndex = Math.floor(slot / 7);
    if (slot % 7 === 0) weeks.push(Array<string | null>(7).fill(null));
    if (slot < offset) continue;

    const date = new Date(first.getTime() + (slot - offset) * DAY_MS);
    weeks[weekIndex][slot % 7] = date.toISOString().slice(0, 10);
    if (date.getUTCDate() === 1) months.push({ label: MONTH_LABELS[date.getUTCMonth()], weekIndex });
  }

  return { weeks, months };
};
