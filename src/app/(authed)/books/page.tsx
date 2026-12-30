"use client";

import { type ChangeEvent, Suspense } from "react";

import { RedirectToSignIn, useAuth } from "@clerk/nextjs";
import { SearchAlertIcon } from "lucide-react";
import { throttle, useQueryStates } from "nuqs";

import PageHeader from "@/components/layout/page-header";
import LibraryFilterPicker from "@/components/library/library-filter-picker";
import LibraryPagination from "@/components/library/library-pagination";
import BaseState from "@/components/shared/base-state";
import BookCard from "@/components/shared/book-card";
import ErrorState from "@/components/shared/error-state";
import LoadingState from "@/components/shared/loading-state";
import type { ReadStatus } from "@/generated/prisma/enums";
import { useBooks } from "@/hooks/book";
import type { SortableField, SortDirection } from "@/lib/book";
import { DEBOUNCE_INTERVAL } from "@/lib/constants";
import { librarySearchParams } from "@/lib/schemas/url-state";
import type { SortOptions } from "@/lib/types";

const SORT_CONFIG: Record<SortOptions, { sortBy: SortableField; sortDirection: SortDirection }> = {
  RECENTLY_UPDATED: { sortBy: "updatedAt", sortDirection: "desc" },
  RECENTLY_ADDED: { sortBy: "createdAt", sortDirection: "desc" },
  RECENTLY_FINISHED: { sortBy: "finishedAt", sortDirection: "desc" },
  TITLE_AZ: { sortBy: "title", sortDirection: "asc" },
  TITLE_ZA: { sortBy: "title", sortDirection: "desc" },
  AUTHOR_AZ: { sortBy: "author", sortDirection: "asc" },
  AUTHOR_ZA: { sortBy: "author", sortDirection: "desc" },
  HIGHEST_RATED: { sortBy: "rating", sortDirection: "desc" },
  LOWEST_RATED: { sortBy: "rating", sortDirection: "asc" },
  SHORTEST_FIRST: { sortBy: "pageCount", sortDirection: "asc" },
  LONGEST_FIRST: { sortBy: "pageCount", sortDirection: "desc" },
  HIGHEST_STEAM: { sortBy: "steamLevel", sortDirection: "desc" },
  LOWEST_STEAM: { sortBy: "steamLevel", sortDirection: "asc" },
  SERIES_ORDER: { sortBy: "series", sortDirection: "asc" },
} as const;

const parseSelectedSort = (value: string): { sortBy: SortableField; sortDirection: SortDirection } => {
  return (
    SORT_CONFIG[value as SortOptions] ?? {
      sortBy: "title" as SortableField,
      sortDirection: "asc" as const,
    }
  );
};
const parseSelectedFilter = (value: ReadStatus | "ALL_BOOKS"): ReadStatus | undefined => {
  if (value === "ALL_BOOKS") {
    return undefined;
  }
  return value;
};

/** Everything that depends on the URL's filters, which Next.js can only read inside a Suspense boundary. */
const LibraryContent = (): React.ReactElement => {
  // Custom hooks
  const { isSignedIn } = useAuth();
  const [params, setParams] = useQueryStates(librarySearchParams, {
    shallow: false,
    history: "push",
    limitUrlUpdates: throttle(DEBOUNCE_INTERVAL),
  });

  const handlePageChange = ({
    newPage,
    prevNextClicked = false,
  }: {
    newPage: number;
    prevNextClicked?: boolean;
  }): void => {
    setParams({ page: newPage });
    if (!prevNextClicked) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  const handlePageSizeChange = (newPageSize: number): void => {
    setParams({ pageSize: newPageSize, page: null });
  };

  // Derived values
  const { sortBy, sortDirection } = parseSelectedSort(params.sort);

  // Custom hooks (depends on derived values)
  const { books, isPending, isError, error, totalPages, totalCount, isEmpty, hasFilters } = useBooks({
    sortBy,
    sortDirection,
    unrated: params.unrated,
    genres: params.genres,
    steamLevels: params.steam,
    finishedYear: params.finished ?? undefined,
    search: params.q,
    status: parseSelectedFilter(params.status),
    page: params.page,
    limit: params.pageSize,
  });

  // Callbacks
  const handleSearchChange = (e: ChangeEvent<HTMLInputElement>): void => {
    setParams({ q: e.target.value, page: null });
  };
  const handleClearFilters = (): void => {
    setParams(null);
  };

  // Early returns
  if (!isSignedIn) {
    return <RedirectToSignIn />;
  }
  if (isError) {
    return <div>Error loading books: {error?.message}</div>;
  }
  if (isPending) {
    return <LoadingState />;
  }
  if (isEmpty && !hasFilters) {
    return (
      <ErrorState
        message="No books in your library"
        linkText="Click here to add your first book"
        href="/books/create"
      />
    );
  }

  return (
    <div className="flex w-full flex-col items-center gap-y-4 px-2 pb-2 sm:px-0">
      <LibraryFilterPicker
        selectedSorting={params.sort}
        onSortingChange={(newSort) => setParams({ sort: newSort, page: null })}
        inputSearch={params.q}
        onSearchChange={handleSearchChange}
        selectedFilter={params.status}
        onFilterChange={(newFilter) => setParams({ status: newFilter, page: null })}
        onClearFilters={handleClearFilters}
        unrated={params.unrated}
        onUnratedChange={(val) => setParams({ unrated: val, page: null })}
        genres={params.genres}
        onGenresChange={(newGenres) => setParams({ genres: newGenres, page: null })}
        steamLevels={params.steam}
        onSteamLevelsChange={(newLevels) => setParams({ steam: newLevels, page: null })}
        finishedYear={params.finished}
        onFinishedYearChange={(year) => setParams({ finished: year, page: null })}
        className="w-full md:w-5/6"
      />
      {isEmpty ? (
        <BaseState Icon={SearchAlertIcon} text="No books match your selected filter/search terms" />
      ) : (
        <div className="grid w-full grid-cols-2 items-center gap-4 px-4 pt-4 sm:grid-cols-3 md:w-5/6 md:grid-cols-4 md:px-0 xl:grid-cols-5 2xl:grid-cols-6">
          {books.map((book) => (
            <BookCard key={book.id} book={book} showStatusButton showRating showGenres />
          ))}
        </div>
      )}
      {books.length > 0 && (
        <span className="text-sm">{`Showing ${(params.page - 1) * params.pageSize + 1}-${Math.min(params.page * params.pageSize, totalCount)} of ${totalCount} books`}</span>
      )}
      {totalPages > 1 && (
        <LibraryPagination
          currentPage={params.page}
          currentPageSize={params.pageSize}
          totalPages={totalPages}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
        />
      )}
    </div>
  );
};

const LibraryPage = (): React.ReactElement => {
  return (
    <>
      <PageHeader title="Library" />
      <Suspense fallback={<LoadingState />}>
        <LibraryContent />
      </Suspense>
    </>
  );
};

export default LibraryPage;
