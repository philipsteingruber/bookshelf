/** The shapes a Summary Card can be rendered in: square for chats, portrait (9:16) for phone stories. */
export const SUMMARY_CARD_FORMATS = ["square", "portrait"] as const;

export type SummaryCardFormat = (typeof SUMMARY_CARD_FORMATS)[number];

export interface SummaryCardSize {
  width: number;
  height: number;
}

// 1080 wide stays sharp when shared on Discord; portrait matches a phone story's 9:16
const SIZES: Record<SummaryCardFormat, SummaryCardSize> = {
  square: { width: 1080, height: 1080 },
  portrait: { width: 1080, height: 1920 },
};

const isSummaryCardFormat = (value: string): value is SummaryCardFormat =>
  (SUMMARY_CARD_FORMATS as readonly string[]).includes(value);

/**
 * Reads the card format from the `format` query value: square when it is missing, null when it names a format
 * the card does not have (the route answers that with 400).
 */
export const parseSummaryCardFormat = (raw: string | null): SummaryCardFormat | null => {
  if (raw == null) return "square";
  return isSummaryCardFormat(raw) ? raw : null;
};

/** The image route for a year's Summary Card; the square card keeps the plain path. */
export const summaryCardPath = (year: number, format: SummaryCardFormat): string => {
  const path = `/api/year-in-review/${year}/summary-card`;
  return format === "square" ? path : `${path}?${new URLSearchParams({ format })}`;
};

/** The rendered size, in pixels, of a Summary Card in the given format. */
export const summaryCardSize = (format: SummaryCardFormat): SummaryCardSize => SIZES[format];
