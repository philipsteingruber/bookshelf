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

/** The month of a date key (YYYY-MM-DD), 0 (January) to 11 (December). */
export const monthIndexOfDateKey = (date: string): number => parseInt(date.slice(5, 7), 10) - 1;

/** Days each arrow key moves on a Reading Calendar: weeks run left to right, weekdays top to bottom. */
const ARROW_STEPS = new Map([
  ["ArrowLeft", -7],
  ["ArrowRight", 7],
  ["ArrowUp", -1],
  ["ArrowDown", 1],
]);

const addDays = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * Where keyboard focus goes from `date` when `key` is pressed on a Reading Calendar: the arrows move a week
 * sideways or a day up or down, Home goes to the year's first day and End to `lastDate` (today, or the
 * year's last day for a past year). A move that would leave the year or land after `lastDate` stays put.
 * Returns null for keys that don't move focus, so the caller leaves them alone.
 */
export const moveReadingCalendarFocus = (
  date: string,
  key: string,
  { year, lastDate }: { year: number; lastDate: string },
): string | null => {
  const firstDate = `${year}-01-01`;
  if (key === "Home") return firstDate;
  if (key === "End") return lastDate;

  const step = ARROW_STEPS.get(key);
  if (step === undefined) return null;
  const target = addDays(date, step);
  return target < firstDate || target > lastDate ? date : target;
};
