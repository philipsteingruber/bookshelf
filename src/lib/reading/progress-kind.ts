import type { ReadingProgress } from "@/generated/prisma/client";
import type { ReadingProgressKind } from "@/generated/prisma/enums";
import type { ReadingProgressWhereInput } from "@/generated/prisma/models/ReadingProgress";
import { newestDate } from "@/lib/common/newest-date";

/** What an entry of one kind means for its book (ADR 0006). Every predicate and filter below is read from these. */
interface KindTraits {
  /** Records reading: it makes a reading day, credits pages and dates "last read". Every other kind is a marker. */
  isReading: boolean;
  /** Sets the progress the book's next reading is credited from. */
  isCreditBaseline: boolean;
  /** Erased when the book is reset to To Read or Read Next. */
  erasedByReset: boolean;
  /** An override moment for the syncs and the automations, like the To Read reset. */
  isOverrideMoment: boolean;
  /** Starts a new attempt at the book: the reading rows before it belong to an earlier attempt. */
  startsAttempt: boolean;
  /** Records that the book was abandoned. */
  recordsAbandonment: boolean;
}

/**
 * The one place that says what each kind of reading-progress entry means; a new kind fails to compile until it has
 * a row here.
 *
 * - Logged progress records reading.
 * - An Abandonment marks the book abandoned. It is no credit baseline, so a stale one can't hide or invent pages,
 *   and a reset keeps it, so it never leaves the year it happened in.
 * - A Restart brings progress back to 0 and starts a new attempt. It is a credit baseline, so pages read again
 *   after it count again, but no reading activity itself: it credits nothing (a drop) and makes no reading day.
 */
const KIND_TRAITS = {
  PROGRESS: {
    isReading: true,
    isCreditBaseline: true,
    erasedByReset: true,
    isOverrideMoment: false,
    startsAttempt: false,
    recordsAbandonment: false,
  },
  ABANDONMENT: {
    isReading: false,
    isCreditBaseline: false,
    erasedByReset: false,
    isOverrideMoment: true,
    startsAttempt: false,
    recordsAbandonment: true,
  },
  RESTART: {
    isReading: false,
    isCreditBaseline: true,
    erasedByReset: true,
    isOverrideMoment: true,
    startsAttempt: true,
    recordsAbandonment: false,
  },
} as const satisfies Record<ReadingProgressKind, KindTraits>;

type Trait = keyof KindTraits;
type KindEntry = Pick<ReadingProgress, "kind">;

const hasTrait =
  (trait: Trait) =>
  (entry: KindEntry): boolean =>
    KIND_TRAITS[entry.kind][trait];

/** The kinds that have `trait`, in the table's order. */
const kindsWith = (trait: Trait): ReadingProgressKind[] =>
  (Object.keys(KIND_TRAITS) as ReadingProgressKind[]).filter((kind) => KIND_TRAITS[kind][trait]);

/** Prisma filter for the entries whose kind has `trait`: the database side of the in-memory predicates. */
const kindWhere = (trait: Trait): { kind: { in: ReadingProgressKind[] } } => ({ kind: { in: kindsWith(trait) } });

/** The kinds of entry that mark an event in a book's history rather than record reading. */
export type HistoryMarkerKind = {
  [Kind in keyof typeof KIND_TRAITS]: (typeof KIND_TRAITS)[Kind]["isReading"] extends true ? never : Kind;
}[keyof typeof KIND_TRAITS];

/**
 * Whether a reading-progress entry marks an event in the book's history (an Abandonment or a Restart) rather than
 * recording reading (ADR 0006). Markers show in the book's history table; they are never reading activity: no
 * reading day, no page credit, no "last read" date.
 */
const isHistoryMarker = <TEntry extends KindEntry>(entry: TEntry): entry is TEntry & { kind: HistoryMarkerKind } =>
  !KIND_TRAITS[entry.kind].isReading;

/** The entries that mark events in the book's history, in their original order. */
export const historyMarkers = <TEntry extends KindEntry>(entries: TEntry[]): (TEntry & { kind: HistoryMarkerKind })[] =>
  entries.filter(isHistoryMarker);

/** Whether a reading-progress entry records reading: the opposite of a history marker. */
export const isReadingRow = hasTrait("isReading");

/** The entries that record reading, in their original order. */
export const readingRows = <TEntry extends KindEntry>(entries: TEntry[]): TEntry[] => entries.filter(isReadingRow);

/** Prisma filter for entries that record reading: the database side of `isReadingRow`. */
export const READING_ROW_WHERE = kindWhere("isReading") satisfies ReadingProgressWhereInput;

/**
 * Prisma relation query for a book's latest reading row, the one that dates its latest reading activity. Spread it
 * into a `readingProgresses` include or select and add the fields to read.
 */
export const LATEST_READING_ROW_QUERY = {
  where: READING_ROW_WHERE,
  orderBy: { createdAt: "desc" },
  take: 1,
} as const satisfies { where: ReadingProgressWhereInput; orderBy: { createdAt: "desc" }; take: 1 };

/** Whether a reading-progress entry sets the progress the book's next reading is credited from. */
const isCreditBaseline = hasTrait("isCreditBaseline");

/** The entries page credit is measured along (reading rows and Restarts), in their original order. */
export const creditBaselineRows = <TEntry extends KindEntry>(entries: TEntry[]): TEntry[] =>
  entries.filter(isCreditBaseline);

/** Prisma filter for the entries page credit is measured along: the database side of `creditBaselineRows`. */
export const CREDIT_BASELINE_WHERE = kindWhere("isCreditBaseline") satisfies ReadingProgressWhereInput;

/**
 * Prisma filter for the entries a reset to To Read or Read Next erases: logged progress and Restarts. Abandonments
 * stay, so a reset never takes an abandonment out of the year it happened in (ADR 0006).
 */
export const RESET_ERASED_WHERE = kindWhere("erasedByReset") satisfies ReadingProgressWhereInput;

/** Whether a reading-progress entry is a Restart: the start of a new attempt at the book. */
export const isRestartEntry = hasTrait("startsAttempt");

/** Prisma filter for Restarts: the database side of `isRestartEntry`. */
export const RESTART_WHERE = kindWhere("startsAttempt") satisfies ReadingProgressWhereInput;

/** Whether a reading-progress entry is an Abandonment. */
export const isAbandonmentEntry = hasTrait("recordsAbandonment");

type DatedEntry = Pick<ReadingProgress, "kind" | "createdAt">;

const latestDateOf = (entries: DatedEntry[], matches: (entry: KindEntry) => boolean): Date | null =>
  newestDate(...entries.filter(matches).map((entry) => entry.createdAt));

/**
 * The date of the book's latest Restart, or null when it was never restarted (ADR 0006): the boundary of its
 * current attempt. The syncs and the automations treat it as an override moment, like the To Read reset.
 */
export const latestRestartDate = (entries: DatedEntry[]): Date | null => latestDateOf(entries, isRestartEntry);

/**
 * The date of the book's latest Abandonment, or null when it was never abandoned (ADR 0006): it dates the book's
 * abandonment. The syncs treat it as an override moment, like the To Read reset.
 */
export const latestAbandonmentDate = (entries: DatedEntry[]): Date | null => latestDateOf(entries, isAbandonmentEntry);

/**
 * The reading rows of a book's current attempt: those logged after its latest Restart, or all of them when it was
 * never restarted (ADR 0006). The book's progress, the book page's graph, pace and completion estimate, and whether
 * deleting an entry resets the book all read this attempt only. In their original order.
 */
export const currentAttemptReadingRows = <TEntry extends DatedEntry>(entries: TEntry[]): TEntry[] => {
  const restartedAt = latestRestartDate(entries);
  return readingRows(entries).filter((entry) => restartedAt === null || entry.createdAt > restartedAt);
};

/**
 * Prisma relation query for a book's override moments (Abandonments and Restarts), as the syncs' override gates
 * need them; read the result with `latestAbandonmentDate` and `latestRestartDate`.
 */
export const HISTORY_MARKER_DATES_QUERY = {
  where: kindWhere("isOverrideMoment"),
  select: { kind: true, createdAt: true },
} satisfies { where: ReadingProgressWhereInput; select: { kind: true; createdAt: true } };
