import { useMemo } from "react";

import type { TRPCClientErrorLike } from "@trpc/client";
import { useDebounce } from "use-debounce";

import { DEBOUNCE_INTERVAL } from "@/lib/constants";
import type { BookFilters } from "@/lib/types";
import type { BookWithPrivacy } from "@/lib/types/book";
import { trpc } from "@/trpc/client";
import type { AppRouter } from "@/trpc/routers/_app";

interface UseBooksReturn {
  books: BookWithPrivacy[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
  isPending: boolean;
  isError: boolean;
  error: TRPCClientErrorLike<AppRouter> | null;
  isEmpty: boolean;
  hasBooks: boolean;
  hasFilters: boolean;
  count: number;
}

export const useBooks = (options?: BookFilters & { enabled?: boolean }): UseBooksReturn => {
  const {
    status,
    rating,
    search,
    unrated,
    genres,
    steamLevels,
    finishedYear,
    sortBy = "title",
    sortDirection = "asc",
    limit = 50,
    enabled = true,
    page = 1,
  } = options || {};

  const [debouncedSearch] = useDebounce(search, DEBOUNCE_INTERVAL);

  // Describes the query behind the books on screen, so it reads the debounced search, not the typed one.
  const hasFilters = !!(
    status ||
    rating ||
    debouncedSearch ||
    unrated ||
    genres?.length ||
    steamLevels?.length ||
    finishedYear
  );

  const { data, isPending, isPlaceholderData, isError, error } = trpc.book.getBooks.useQuery(
    {
      status,
      rating,
      search: debouncedSearch,
      sortBy,
      sortDirection,
      limit,
      page,
      unrated,
      genres,
      steamLevels,
      finishedYear,
    },
    { enabled, placeholderData: (prev) => prev },
  );

  const books: BookWithPrivacy[] = useMemo(() => data?.books || [], [data?.books]);

  // Placeholder data is the previous query's result, so it can't tell whether the current one is empty.
  const isEmpty = books.length === 0 && !isPending && !isPlaceholderData;
  const count = books.length;
  const hasBooks = count > 0;

  return {
    books,
    totalCount: data?.totalCount ?? 0,
    totalPages: data?.totalCount ? Math.ceil(data.totalCount / limit) : 0,
    isPending,
    isError,
    error,
    isEmpty,
    hasBooks,
    hasFilters,
    count,
    currentPage: page,
  } satisfies UseBooksReturn;
};
