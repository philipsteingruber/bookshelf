/** The shapes a Summary Card can be rendered in: square for chats, portrait (9:16) for phone stories. */
export const SUMMARY_CARD_FORMATS = ["square", "portrait"] as const;

export type SummaryCardFormat = (typeof SUMMARY_CARD_FORMATS)[number];

/** The format a card gets when none is chosen; it keeps the plain image path and file name. */
export const DEFAULT_SUMMARY_CARD_FORMAT: SummaryCardFormat = "square";

export interface SummaryCardSize {
  width: number;
  height: number;
}

/** Everything that differs between the Summary Card formats, apart from the layout the route renders. */
export interface SummaryCardFormatSpec {
  /** Names the format on the toggle and in the preview's alt text. */
  label: string;
  /** The rendered size, in pixels. */
  size: SummaryCardSize;
  /** The most top-rated covers the card shows, in rows of five. */
  maxCovers: number;
}

// 1080 wide stays sharp when shared on Discord; portrait matches a phone story's 9:16 and has room for a
// second row of covers
export const SUMMARY_CARD_FORMAT_SPECS: Record<SummaryCardFormat, SummaryCardFormatSpec> = {
  square: { label: "Square", size: { width: 1080, height: 1080 }, maxCovers: 5 },
  portrait: { label: "Portrait", size: { width: 1080, height: 1920 }, maxCovers: 10 },
};

const isSummaryCardFormat = (value: string): value is SummaryCardFormat =>
  (SUMMARY_CARD_FORMATS as readonly string[]).includes(value);

/**
 * Reads the card format from the `format` query value: the default when it is missing, null when it names a
 * format the card does not have (the route answers that with 400).
 */
export const parseSummaryCardFormat = (raw: string | null): SummaryCardFormat | null => {
  if (raw == null) return DEFAULT_SUMMARY_CARD_FORMAT;
  return isSummaryCardFormat(raw) ? raw : null;
};

/** The image route for a year's Summary Card; the default format keeps the plain path. */
export const summaryCardPath = (year: number, format: SummaryCardFormat): string => {
  const path = `/api/year-in-review/${year}/summary-card`;
  return format === DEFAULT_SUMMARY_CARD_FORMAT ? path : `${path}?${new URLSearchParams({ format })}`;
};

/** The downloaded card's file name; the default format is named after the year alone. */
export const summaryCardFileName = (year: number, format: SummaryCardFormat): string =>
  format === DEFAULT_SUMMARY_CARD_FORMAT ? `year-in-review-${year}.png` : `year-in-review-${year}-${format}.png`;
