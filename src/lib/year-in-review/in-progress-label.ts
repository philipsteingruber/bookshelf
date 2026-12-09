/** Marks a label for a year that is still running (the current year's live preview). */
export const IN_PROGRESS_SUFFIX = "so far";

/** The label, followed by "so far" while the year is still in progress. */
export const withInProgressSuffix = (label: string, isInProgress: boolean): string =>
  isInProgress ? `${label} ${IN_PROGRESS_SUFFIX}` : label;
