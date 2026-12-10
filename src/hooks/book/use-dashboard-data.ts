"use client";

import type { TRPCClientErrorLike } from "@trpc/client";

import type { BookWithPrivacy } from "@/lib/types/book";
import { trpc } from "@/trpc/client";
import type { AppRouter } from "@/trpc/routers/_app";

interface UseDashBoardDataReturns {
  readingBooks: BookWithPrivacy[];
  readingBooksCount: number;
  readNextBooks: BookWithPrivacy[];
  readNextBooksCount: number;
  recentlyReadBooks: BookWithPrivacy[];
  isPending: boolean;
  isError: boolean;
  error: TRPCClientErrorLike<AppRouter> | null;
}

export const useDashBoardData = ({ includePrivate }: { includePrivate: boolean }): UseDashBoardDataReturns => {
  // Keep the previous lists on screen while the toggle refetches, instead of the page-wide loading state.
  const { data, isPending, isError, error } = trpc.book.getDashBoardBooks.useQuery(
    { includePrivate },
    { placeholderData: (previous) => previous },
  );

  // The previous lists may still hold Private Books right after the toggle is switched off.
  const visible = (books: BookWithPrivacy[] | undefined): BookWithPrivacy[] =>
    (books ?? []).filter((book) => includePrivate || !book.privacy.isPrivate);

  return {
    readingBooks: visible(data?.readingBooks),
    readingBooksCount: data?.readingBooksCount ?? 0,
    readNextBooks: visible(data?.readNextBooks),
    readNextBooksCount: data?.readNextBooksCount ?? 0,
    recentlyReadBooks: visible(data?.recentlyReadBooks),
    isPending,
    isError,
    error,
  };
};
