import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { withEffectivePrivacy } from "@/lib/book";
import type { PrivacyGenre } from "@/lib/book";
import { createFakeBook } from "@/lib/test-utils";

import BookCard, { CARD_GENRE_LIMIT, NARROW_CARD_GENRE_LIMIT } from "./book-card";

vi.mock("@/trpc/client", () => {
  const useMutation = (): { mutate: () => void; isPending: boolean } => ({ mutate: vi.fn(), isPending: false });
  return {
    trpc: {
      useUtils: () => ({ book: { getBook: { prefetch: vi.fn() } } }),
      book: {
        updateReadingStatus: { useMutation },
        updatePageCount: { useMutation },
        updateRating: { useMutation },
      },
    },
  };
});

const genres = (...names: string[]): PrivacyGenre[] => names.map((name) => ({ name, isPrivate: false }));

const renderCard = (bookGenres: PrivacyGenre[], showGenres = true): void => {
  render(
    <BookCard
      book={withEffectivePrivacy(createFakeBook({ genres: bookGenres }))}
      showStatusButton={false}
      showGenres={showGenres}
    />,
  );
};

// A card renders one Genre list per card width; CSS shows the one that fits, which jsdom can't evaluate.
const genreList = (width: "narrow" | "wide"): HTMLElement => screen.getByTestId(`genre-list-${width}`);

// The Genre names shown as badges in one card width's list, leaving out the "+N" count of hidden ones.
const visibleGenres = (width: "narrow" | "wide" = "wide"): (string | null)[] =>
  within(genreList(width))
    .getAllByRole("listitem")
    .map((item) => item.textContent)
    .filter((text) => !text?.startsWith("+"));

describe("BookCard", () => {
  it("shows no more Genres than the card's Genre limit on a wide card", () => {
    renderCard(genres("Crime", "Fantasy", "Horror", "Mystery", "Romance", "Thriller"));

    expect(visibleGenres()).toHaveLength(CARD_GENRE_LIMIT);
  });

  it("shows the alphabetically first Genres", () => {
    renderCard(genres("Mystery", "Horror", "Crime", "Fantasy"));

    expect(visibleGenres()).toEqual(["Crime", "Fantasy", "Horror", "Mystery"].slice(0, CARD_GENRE_LIMIT));
  });

  it("shows a badge counting the Genres that don't fit", () => {
    renderCard(genres("Horror", "Crime", "Fantasy", "Thriller"));

    expect(within(genreList("wide")).getByText("+2")).toBeInTheDocument();
  });

  it("omits the hidden-Genre count when every Genre fits", () => {
    renderCard(genres("Horror", "Crime"));

    expect(within(genreList("wide")).queryByText(/^\+\d+$/)).not.toBeInTheDocument();
  });

  it("shows no Genre badges unless showGenres is set", () => {
    renderCard(genres("Horror"), false);

    expect(screen.queryByText("Horror")).not.toBeInTheDocument();
  });

  it("labels the Genre list with every Genre name, including hidden ones", () => {
    renderCard(genres("Horror", "Crime", "Fantasy"));

    expect(within(genreList("wide")).getByRole("list", { name: "Genres: Crime, Fantasy, Horror" })).toBeInTheDocument();
  });

  it("shows fewer Genres on a narrow card than on a wide one", () => {
    renderCard(genres("Crime", "Fantasy", "Horror", "Mystery"));

    expect(visibleGenres("narrow")).toHaveLength(NARROW_CARD_GENRE_LIMIT);
  });

  it("counts every Genre past the narrow card's limit in its hidden-Genre badge", () => {
    renderCard(genres("Horror", "Crime", "Fantasy", "Thriller"));

    expect(within(genreList("narrow")).getByText(`+${4 - NARROW_CARD_GENRE_LIMIT}`)).toBeInTheDocument();
  });

  it("keeps the Genre row for a book without Genres", () => {
    renderCard([]);

    expect(screen.getByTestId("genre-row")).toBeInTheDocument();
  });

  describe("status button", () => {
    const renderCardWithStatus = (): void => {
      render(
        <BookCard book={withEffectivePrivacy(createFakeBook({ status: "READING", genres: [] }))} showStatusButton />,
      );
    };

    it("opens the reading status dialog when clicked", async () => {
      renderCardWithStatus();

      await userEvent.click(screen.getByRole("button", { name: "Reading" }));

      expect(screen.getByRole("dialog", { name: "Change reading status" })).toBeInTheDocument();
    });

    // A button inside the card's link would follow it on click, and clicks in the portalled dialog bubble to it too
    it("sits outside the link to the book's details page", () => {
      renderCardWithStatus();

      expect(screen.getByRole("button", { name: "Reading" }).closest("a")).toBeNull();
    });

    it("leaves the card linking to the book's details page", () => {
      const book = createFakeBook({ status: "READING", genres: [] });
      render(<BookCard book={withEffectivePrivacy(book)} showStatusButton />);

      expect(screen.getByRole("link")).toHaveAttribute("href", `/books/${book.id}`);
    });
  });
});
