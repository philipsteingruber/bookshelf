/** The newest of the given dates, skipping missing ones; null when every one is missing. */
export const newestDate = (...dates: (Date | null | undefined)[]): Date | null =>
  dates.reduce<Date | null>(
    (newest, date) => (date != null && (newest === null || date > newest) ? date : newest),
    null,
  );
