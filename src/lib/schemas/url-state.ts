"use client";

import {
  createParser,
  createSerializer,
  parseAsArrayOf,
  parseAsBoolean,
  parseAsInteger,
  parseAsNumberLiteral,
  parseAsString,
  parseAsStringLiteral,
} from "nuqs";

import { STEAM_LEVELS } from "@/lib/book/steam-level";
import { DEFAULT_FILTER, DEFAULT_SORTING, READ_STATUS_OPTIONS, sortGroups, VALIDATION_LIMITS } from "@/lib/constants";
import { DEFAULT_PERIOD, type PeriodSelection, periodSelectionSchema } from "@/lib/period-stats/period";
import type { SortOptions } from "@/lib/types";

const sortOptionValues = sortGroups.flatMap((group) => group.items.map((item) => item.value)) as SortOptions[];

const statusFilterValues = ["ALL_BOOKS", ...READ_STATUS_OPTIONS] as const;

export const sortParser = parseAsStringLiteral(sortOptionValues).withDefault(DEFAULT_SORTING);
export const statusParser = parseAsStringLiteral(statusFilterValues).withDefault(DEFAULT_FILTER);
export const searchParser = parseAsString.withDefault("");
export const pageParser = parseAsInteger.withDefault(1);
export const pageSizeParser = parseAsInteger.withDefault(VALIDATION_LIMITS.BOOKS_QUERY_DEFAULT);
export const unratedParser = parseAsBoolean.withDefault(false);
export const genresParser = parseAsArrayOf(parseAsString).withDefault([]);
export const steamLevelsParser = parseAsArrayOf(parseAsNumberLiteral(STEAM_LEVELS)).withDefault([]);
export const finishedYearParser = parseAsInteger;

export const librarySearchParams = {
  sort: sortParser,
  status: statusParser,
  q: searchParser,
  page: pageParser,
  pageSize: pageSizeParser,
  unrated: unratedParser,
  genres: genresParser,
  steam: steamLevelsParser,
  finished: finishedYearParser,
};

// Builds a Library URL from typed values, so a renamed sort or status breaks the build instead of the link.
export const serializeLibraryUrl = createSerializer(librarySearchParams);

/** Joins a custom range's first and last day in the URL: `2025-02-03..2025-04-05`. */
const RANGE_SEPARATOR = "..";

const periodFromUrl = (value: string): PeriodSelection | null => {
  const [from, to, ...rest] = value.split(RANGE_SEPARATOR);
  const candidate = to !== undefined && rest.length === 0 ? { from, to } : /^\d+$/.test(value) ? Number(value) : value;
  const result = periodSelectionSchema.safeParse(candidate);
  return result.success ? result.data : null;
};

const periodToUrl = (period: PeriodSelection): string =>
  typeof period === "object" ? `${period.from}${RANGE_SEPARATOR}${period.to}` : String(period);

/** The Stats page's Period: a preset name, a year, or a custom range. Anything invalid reads as This year. */
export const periodParser = createParser({ parse: periodFromUrl, serialize: periodToUrl })
  .withOptions({ clearOnDefault: true })
  .withDefault(DEFAULT_PERIOD);

export const statsSearchParams = { period: periodParser, genres: genresParser };
