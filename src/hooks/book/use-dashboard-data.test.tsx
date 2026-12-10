import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useDashBoardData } from "@/hooks/book/use-dashboard-data";
import { withEffectivePrivacy } from "@/lib/book";
import { createFakeBook, createMockUseQueryReturn } from "@/lib/test-utils";
import { trpc } from "@/trpc/client";

// Mock the trpc client
vi.mock("@/trpc/client", () => ({
  trpc: {
    book: {
      getDashBoardBooks: {
        useQuery: vi.fn().mockReturnValue({
          data: undefined,
          isPending: false,
          isError: false,
          error: null,
        }),
      },
    },
  },
}));

describe("useDashBoardData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset mock to default empty state
    vi.mocked(trpc.book.getDashBoardBooks.useQuery).mockReturnValue(createMockUseQueryReturn({ data: undefined }));
  });

  it("returns empty arrays when data is undefined", () => {
    const { result } = renderHook(() => useDashBoardData({ includePrivate: false }));

    expect(result.current.readingBooks).toEqual([]);
    expect(result.current.readNextBooks).toEqual([]);
    expect(result.current.recentlyReadBooks).toEqual([]);
    expect(result.current.readingBooksCount).toBe(0);
    expect(result.current.readNextBooksCount).toBe(0);
  });

  it("returns reading books from data", () => {
    const fakeReadingBooks = [
      withEffectivePrivacy(createFakeBook({ id: 1, title: "Reading Book 1" })),
      withEffectivePrivacy(createFakeBook({ id: 2, title: "Reading Book 2" })),
    ];

    vi.mocked(trpc.book.getDashBoardBooks.useQuery).mockReturnValue(
      createMockUseQueryReturn({
        data: {
          readingBooks: fakeReadingBooks,
          readingBooksCount: 5,
          readNextBooks: [],
          readNextBooksCount: 0,
          recentlyReadBooks: [],
        },
      }),
    );

    const { result } = renderHook(() => useDashBoardData({ includePrivate: false }));

    expect(result.current.readingBooks).toEqual(fakeReadingBooks);
    expect(result.current.readingBooksCount).toBe(5);
  });

  it("returns read next books from data", () => {
    const fakeReadNextBooks = [withEffectivePrivacy(createFakeBook({ id: 3, title: "Read Next Book 1" }))];

    vi.mocked(trpc.book.getDashBoardBooks.useQuery).mockReturnValue(
      createMockUseQueryReturn({
        data: {
          readingBooks: [],
          readingBooksCount: 0,
          readNextBooks: fakeReadNextBooks,
          readNextBooksCount: 3,
          recentlyReadBooks: [],
        },
      }),
    );

    const { result } = renderHook(() => useDashBoardData({ includePrivate: false }));

    expect(result.current.readNextBooks).toEqual(fakeReadNextBooks);
    expect(result.current.readNextBooksCount).toBe(3);
  });

  it("returns recently read books from data", () => {
    const fakeRecentlyReadBooks = [withEffectivePrivacy(createFakeBook({ id: 4, title: "Recently Read Book" }))];

    vi.mocked(trpc.book.getDashBoardBooks.useQuery).mockReturnValue(
      createMockUseQueryReturn({
        data: {
          readingBooks: [],
          readingBooksCount: 0,
          readNextBooks: [],
          readNextBooksCount: 0,
          recentlyReadBooks: fakeRecentlyReadBooks,
        },
      }),
    );

    const { result } = renderHook(() => useDashBoardData({ includePrivate: false }));

    expect(result.current.recentlyReadBooks).toEqual(fakeRecentlyReadBooks);
  });

  it("passes through isPending from query", () => {
    vi.mocked(trpc.book.getDashBoardBooks.useQuery).mockReturnValue(
      createMockUseQueryReturn({
        data: undefined,
        isPending: true,
      }),
    );

    const { result } = renderHook(() => useDashBoardData({ includePrivate: false }));

    expect(result.current.isPending).toBe(true);
  });

  it("passes through the query's error state", () => {
    const mockError = new Error("Test error");

    vi.mocked(trpc.book.getDashBoardBooks.useQuery).mockReturnValue(
      createMockUseQueryReturn({
        data: undefined,
        isError: true,
        error: mockError,
      }),
    );

    const { result } = renderHook(() => useDashBoardData({ includePrivate: false }));

    expect(result.current.isError).toBe(true);
    expect(result.current.error).toEqual(mockError);
  });

  it("asks for Private Books when told to include them", () => {
    renderHook(() => useDashBoardData({ includePrivate: true }));

    expect(trpc.book.getDashBoardBooks.useQuery).toHaveBeenCalledWith({ includePrivate: true }, expect.anything());
  });

  it("leaves out Private Books still held from an earlier result when they are hidden", () => {
    const publicBook = withEffectivePrivacy(createFakeBook({ id: 5, privacyMode: "PUBLIC" }));
    const privateBook = withEffectivePrivacy(createFakeBook({ id: 6, privacyMode: "PRIVATE" }));

    vi.mocked(trpc.book.getDashBoardBooks.useQuery).mockReturnValue(
      createMockUseQueryReturn({
        data: {
          readingBooks: [publicBook, privateBook],
          readingBooksCount: 1,
          readNextBooks: [privateBook, publicBook],
          readNextBooksCount: 2,
          recentlyReadBooks: [privateBook],
        },
      }),
    );

    const { result } = renderHook(() => useDashBoardData({ includePrivate: false }));

    expect(result.current.readingBooks).toEqual([publicBook]);
    expect(result.current.readNextBooks).toEqual([publicBook]);
    expect(result.current.recentlyReadBooks).toEqual([]);
  });
});
