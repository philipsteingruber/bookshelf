import z from "zod";

import { PrivacyMode, ReadingProgressKind, ReadStatus } from "@/generated/prisma/enums";

import { ratingSchema } from "./rating";

const currentYear = new Date().getFullYear();

const emptyToNullNumber = z.preprocess((v) => (v === "" ? null : v), z.coerce.number().nullable());
const emptyToNullString = z.preprocess((v) => (v === "" ? null : v), z.string().nullable());
const emptyToNullDate = z.preprocess((v) => (v === "" ? null : v), z.coerce.date().nullable());
const emptyToNullUrl = z.preprocess((v) => (v === "" ? null : v), z.url().nullable());
// Series are saved by trimmed name, so the duplicate check and the save both see that name; a blank one is no series.
const seriesName = z.preprocess((v) => (typeof v === "string" ? v.trim() || null : v), z.string().nullable());
// goodreadsRating is a Prisma Decimal, which JSON.stringify writes as a string such as "4.12".
const decimalString = z.preprocess((v) => (typeof v === "string" ? Number(v) : v), z.number().nullable());

export const importJSONSchema = z.object({
  user: z
    .object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      defaultReadingThreshold: z.number().nonnegative().int(),
      minimumPagesForStreak: z.number().nonnegative().int(),
      timezone: z.string(),
      createdAt: z.coerce.date(),
    })
    .nullable(),
  books: z.array(
    z.object({
      id: z.number().nonnegative(),
      title: z.string().min(1),
      titleSort: z.string().min(1),
      author: z.string().min(1),
      authorSort: z.string().min(1),
      pageCount: z.number().int().min(1).nullable(),
      progress: z.number().min(0).max(100),
      rating: ratingSchema.nullable(),
      goodreadsRating: decimalString.pipe(z.number().min(1).max(5).nullable()),
      goodreadsUrl: emptyToNullUrl,
      googleBooksUrl: emptyToNullUrl,
      review: z.string().nullable(),
      coverUrl: emptyToNullUrl,
      isbn: emptyToNullString,
      // Optional: exports made before calibreId/resetAt were exported don't have them.
      calibreId: z.number().int().positive().nullable().optional(),
      series: seriesName,
      seriesIndex: z.number().positive().nullable(),
      publishedYear: z
        .number()
        .min(1800)
        .max(currentYear + 1)
        .nullable(),
      summary: z.string().nullable(),
      status: z.enum(Object.values(ReadStatus)),
      // Defaulted: exports made before Private Books (ADR 0003) import as Automatic with no Genres.
      privacyMode: z.enum(Object.values(PrivacyMode)).default("AUTOMATIC"),
      genres: z.array(z.string().min(1)).default([]),
      userId: z.cuid(),
      startedAt: z.coerce.date().nullable(),
      finishedAt: z.coerce.date().nullable(),
      // Legacy, read-only: exports made while dnfAt existed carry it, and a DNF book's dnfAt imports as an
      // Abandonment entry (ADR 0006). Newer exports and those that predate dnfAt don't have it.
      dnfAt: z.coerce.date().nullable().optional(),
      resetAt: z.coerce.date().nullable().optional(),
      createdAt: z.coerce.date(),
      updatedAt: z.coerce.date(),
    }),
  ),
  readingProgress: z.array(
    z.object({
      id: z.cuid(),
      userId: z.cuid(),
      bookId: z.int().nonnegative(),
      progress: z.number().min(0).max(100),
      // Exports from before entry kinds (ADR 0006) hold plain progress only
      kind: z.enum(Object.values(ReadingProgressKind)).default("PROGRESS"),
      comments: z.string().nullable(),
      createdAt: z.coerce.date(),
      updatedAt: z.coerce.date(),
      book: z.object({
        id: z.number(),
        title: z.string(),
        author: z.string(),
      }),
    }),
  ),
  readingGoals: z.array(
    z.object({
      id: z.cuid(),
      year: z.number(),
      goal: z.int().nonnegative(),
      userId: z.cuid(),
    }),
  ),
  // Defaulted: exports made before Private Books have no Genres.
  genres: z.array(z.object({ name: z.string().min(1), isPrivate: z.boolean() })).default([]),
  // Ignored: exports made before reading stats were computed on read (ADR 0004) carry them.
  userStats: z.unknown().optional(),
  exportDate: z.string().min(1),
});

export const bookCSVSchema = z.object({
  id: z.string(),

  title: z.string().min(1),
  author: z.string().min(1),

  review: emptyToNullString,
  summary: emptyToNullString,

  pageCount: emptyToNullNumber.pipe(z.number().int().min(1).nullable()),
  progress: z.coerce.number().min(0).max(100),

  status: z.enum(Object.values(ReadStatus)),

  rating: emptyToNullNumber.pipe(ratingSchema.nullable()),
  goodreadsRating: emptyToNullNumber.pipe(z.number().min(1).max(5).nullable()),
  seriesIndex: emptyToNullNumber.pipe(z.number().positive().nullable()),
  publishedYear: emptyToNullNumber.pipe(
    z
      .number()
      .min(1800)
      .max(currentYear + 1)
      .nullable(),
  ),

  goodreadsUrl: emptyToNullUrl,
  googleBooksUrl: emptyToNullUrl,
  coverUrl: emptyToNullUrl,

  series: seriesName,
  isbn: emptyToNullString,
  // Optional: CSV exports made before calibreId/resetAt were exported have no such columns.
  calibreId: emptyToNullNumber.pipe(z.number().int().positive().nullable()).optional(),

  startedAt: emptyToNullDate,
  finishedAt: emptyToNullDate,
  // Legacy, read-only: only CSV exports made while dnfAt existed have this column; a DNF book's dnfAt imports
  // as an Abandonment entry (ADR 0006).
  dnfAt: emptyToNullDate.optional(),
  resetAt: emptyToNullDate.optional(),

  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export const progressCSVSchema = z.object({
  id: z.cuid(),

  bookId: z.string(),

  bookTitle: z.string().min(1),
  bookAuthor: z.string().min(1),

  progress: z.coerce.number().min(0).max(100),
  // CSV exports from before entry kinds (ADR 0006) have no such column and hold plain progress only.
  kind: z.enum(Object.values(ReadingProgressKind)).default("PROGRESS"),

  comments: emptyToNullString,

  createdAt: z.coerce.date(),
});

export const goalCSVSchema = z.object({
  id: z.cuid(),

  year: z.coerce.number().int().min(2000),
  goal: z.coerce.number().int().positive(),
});
