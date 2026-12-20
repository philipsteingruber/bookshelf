import { addDays, format, isValid, parse, subMonths } from "date-fns";
import z from "zod";

/** The Periods the picker offers by name; a past calendar year is chosen by its number. */
export const PERIOD_PRESETS = ["this-year", "last-12-months", "all-time"] as const;
export type PeriodPreset = (typeof PERIOD_PRESETS)[number];

export const DEFAULT_PERIOD: PeriodPreset = "this-year";

const DATE_KEY_FORMAT = "yyyy-MM-dd";

/** A YYYY-MM-DD day key as a local Date, or an invalid Date when it isn't a day on the calendar. */
export const parseDateKey = (key: string): Date => parse(key, DATE_KEY_FORMAT, new Date(0));

/** A local Date's calendar day as YYYY-MM-DD. */
export const formatDateKey = (date: Date): string => format(date, DATE_KEY_FORMAT);

/** A calendar day as YYYY-MM-DD; parsing round-trips it, so 2025-02-30 is rejected. */
export const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((key) => {
    const date = parseDateKey(key);
    return isValid(date) && formatDateKey(date) === key;
  }, "Not a calendar day");

export const customRangeSchema = z
  .object({ from: dateKeySchema, to: dateKeySchema })
  // Day keys sort as strings in calendar order
  .refine(({ from, to }) => from <= to, "The first day can't be after the last day");

export type CustomRange = z.infer<typeof customRangeSchema>;

/** What the reader picked: a preset, a past calendar year, or a custom range. */
export const periodSelectionSchema = z.union([z.enum(PERIOD_PRESETS), z.int().min(1).max(9999), customRangeSchema]);

export type PeriodSelection = z.infer<typeof periodSelectionSchema>;

/** A Period as whole days in the reader's timezone, both ends included, as YYYY-MM-DD keys. */
export interface Period {
  from: string;
  to: string;
}

export interface ResolvePeriodContext {
  /** Today as YYYY-MM-DD in the reader's timezone. */
  today: string;
  /** The reader's first reading day as YYYY-MM-DD, or null when there is none; where All time starts. */
  earliest: string | null;
}

const earlierKey = (a: string, b: string): string => (a <= b ? a : b);

/** The days a selection covers, as chosen, before the cut-off at today. */
const chosenDays = (selection: PeriodSelection, { today, earliest }: ResolvePeriodContext): Period => {
  if (typeof selection === "number") return { from: `${selection}-01-01`, to: `${selection}-12-31` };
  if (typeof selection === "object") return selection;

  switch (selection) {
    case "this-year":
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case "last-12-months":
      return { from: formatDateKey(addDays(subMonths(parseDateKey(today), 12), 1)), to: today };
    case "all-time":
      return { from: earliest ?? today, to: today };
  }
};

/** The days a selection covers. No Period runs past today: one that starts after today is today alone. */
export const resolvePeriod = (selection: PeriodSelection, context: ResolvePeriodContext): Period => {
  const { from, to } = chosenDays(selection, context);
  const end = earlierKey(to, context.today);
  return { from: earlierKey(from, end), to: end };
};
