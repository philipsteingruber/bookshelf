import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useBooks } from "@/hooks/book";

import LibraryPage from "./library-page";

vi.mock("@clerk/nextjs", () => ({
  RedirectToSignIn: () => null,
  useAuth: () => ({ isSignedIn: true }),
}));

vi.mock("nuqs", async () => ({
  ...(await vi.importActual("nuqs")),
  throttle: vi.fn(),
  useQueryStates: () => [
    {
      sort: "TITLE_AZ" as const,
      status: "ALL_BOOKS" as const,
      q: "",
      page: 1,
      pageSize: 24,
      unrated: false,
      genres: [] as string[],
      finished: null,
    },
    vi.fn(),
  ],
}));

vi.mock("@/hooks/book", () => ({ useBooks: vi.fn() }));

vi.mock("@/trpc/client", () => ({
  trpc: {
    book: {
      getLibraryFilterOptions: { useQuery: () => ({ data: { genres: [], finishedYears: [] } }) },
    },
  },
}));

vi.mock("@/components/books/book-card", () => ({ default: () => null }));
vi.mock("@/components/library/library-pagination", () => ({ default: () => null }));

const mockEmptyLibrary = ({ hasFilters }: { hasFilters: boolean }): void => {
  vi.mocked(useBooks).mockReturnValue({
    books: [],
    totalCount: 0,
    totalPages: 0,
    currentPage: 1,
    isPending: false,
    isError: false,
    error: null,
    isEmpty: true,
    hasBooks: false,
    hasFilters,
    count: 0,
  });
};

describe("LibraryPage empty states", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("tells the user nothing matches when filters are active and no books come back", () => {
    mockEmptyLibrary({ hasFilters: true });

    render(<LibraryPage />);

    expect(screen.getByText("No books match your selected filter/search terms")).toBeInTheDocument();
  });

  it("keeps the filters on screen when nothing matches so they can be reset", () => {
    mockEmptyLibrary({ hasFilters: true });

    render(<LibraryPage />);

    expect(screen.getByRole("button", { name: "Reset filters" })).toBeInTheDocument();
  });

  it("links to adding a first book when no filters are active and the library is empty", () => {
    mockEmptyLibrary({ hasFilters: false });

    render(<LibraryPage />);

    expect(screen.getByRole("link", { name: "Click here to add your first book" })).toHaveAttribute(
      "href",
      "/books/create",
    );
  });
});
