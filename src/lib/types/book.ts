import type { BookGetPayload } from "@/generated/prisma/models/Book";
import type z from "zod";

import type { EffectivePrivacy, PrivacyGenre } from "@/lib/book/privacy";
import type { bookFiltersSchema } from "@/lib/schemas/book-filters";

export type BookFilters = z.infer<typeof bookFiltersSchema>;

export type SeriesInfo = { series: string; seriesIndex: number };
export type ScrapeData = {
  title: string;
  author: string;
  publishedYear: number;
  seriesInfo?: SeriesInfo;
  summary?: string;
  goodreadsUrl?: string;
};

/**
 * Book with the series relation included. Use this type whenever series name
 * display or editing is needed. All book-fetching procedures return this type.
 */
export type BookWithSeries = BookGetPayload<{ include: { series: true } }>;

/** A book carrying its effective privacy, as `withEffectivePrivacy` returns it. */
export type WithPrivacy<T> = T & { privacy: EffectivePrivacy };

/**
 * A BookWithSeries carrying its effective privacy, as returned by the library
 * (`getBooks`) and book detail (`getBook`) queries.
 */
export type BookWithPrivacy = WithPrivacy<BookWithSeries & { genres: PrivacyGenre[] }>;
