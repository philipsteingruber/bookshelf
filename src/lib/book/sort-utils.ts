import type { BookOrderByWithRelationInput } from "@/generated/prisma/internal/prismaNamespace";

import type { SortableField, SortDirection } from "@/lib/schemas/book-filters";

// Offset pagination needs a total order: without a unique last key, rows that tie on the
// sort value can come back in a different order per page, so a book repeats or goes missing.
const TIE_BREAKER: BookOrderByWithRelationInput = { id: "asc" };

export function toOrderBy(sortBy: SortableField, direction: SortDirection): BookOrderByWithRelationInput[] {
  return [...sortKeys(sortBy, direction), TIE_BREAKER];
}

function sortKeys(sortBy: SortableField, direction: SortDirection): BookOrderByWithRelationInput[] {
  switch (sortBy) {
    case "title":
      return [{ titleSort: direction }];
    case "author":
      return [{ authorSort: direction }];
    case "series":
      return [{ series: { nameSort: "asc" } }, { seriesIndex: "asc" }, { titleSort: "asc" }];
    case "finishedAt":
      return [{ finishedAt: { sort: direction, nulls: "last" } }, { titleSort: "asc" }];
    case "createdAt":
      return [{ createdAt: direction }];
    case "updatedAt":
      return [{ updatedAt: direction }];
    case "rating":
      return [{ rating: direction }];
    case "pageCount":
      return [{ pageCount: { sort: direction, nulls: "last" } }];
    case "steamLevel":
      return [{ steamLevel: { sort: direction, nulls: "last" } }, { titleSort: "asc" }];
    default: {
      const _exhaustive: never = sortBy;
      throw new Error(`Unhandled sort field: ${_exhaustive}`);
    }
  }
}
