import z from "zod";

import { ReadStatus } from "@/generated/prisma/enums";

import { STEAM_LEVELS } from "../book/steam-level";
import { VALIDATION_LIMITS } from "../constants";
import { ratingSchema } from "./rating";

export const SORTABLE_FIELDS = [
  "title",
  "author",
  "series",
  "finishedAt",
  "createdAt",
  "updatedAt",
  "rating",
  "pageCount",
  "steamLevel",
] as const;

export type SortableField = (typeof SORTABLE_FIELDS)[number];

export const SORT_DIRECTIONS = ["asc", "desc"] as const;

export type SortDirection = (typeof SORT_DIRECTIONS)[number];

export const bookFiltersSchema = z
  .object({
    status: z.enum(Object.values(ReadStatus)).optional(),
    rating: ratingSchema.optional(), // Minimum rating
    search: z.string().optional(), // Search in title, author, series, ISBN and Genre
    sortBy: z.enum(SORTABLE_FIELDS).optional(),
    sortDirection: z.enum(SORT_DIRECTIONS).optional(),
    limit: z.number().min(1).max(VALIDATION_LIMITS.BOOKS_QUERY_MAX).optional(),
    page: z.number().int().min(1).optional(),
    unrated: z.boolean().optional(),
    genres: z.array(z.string()).optional(), // Genre names; a book matches if it has any of them
    steamLevels: z.array(z.literal(STEAM_LEVELS)).optional(), // A book matches if it has any of them
    finishedYear: z.number().int().optional(), // In the reader's timezone
  })
  .optional();
