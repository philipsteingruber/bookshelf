import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { withEffectivePrivacy } from "@/lib/book";
import type { PrivacyGenre } from "@/lib/book";
import { createFakeBook } from "@/lib/test-utils";

import BookCard, { CARD_GENRE_LIMIT } from "./book-card";

vi.mock("@/trpc/client", () => ({
  trpc: {
    useUtils: () => ({ book: { getBook: { prefetch: vi.fn() } } }),
  },
}));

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

// The Genre names shown as badges, leaving out the "+N" count of hidden ones.
const visibleGenres = (): (string | null)[] =>
  screen
    .getAllByRole("listitem")
    .map((item) => item.textContent)
    .filter((text) => !text?.startsWith("+"));

describe("BookCard", () => {
  it("shows no more Genres than the card's Genre limit", () => {
    renderCard(genres("Crime", "Fantasy", "Horror", "Mystery", "Romance", "Thriller"));

    expect(visibleGenres()).toHaveLength(CARD_GENRE_LIMIT);
  });

  it("shows the alphabetically first Genres", () => {
    renderCard(genres("Mystery", "Horror", "Crime", "Fantasy"));

    expect(visibleGenres()).toEqual(["Crime", "Fantasy", "Horror", "Mystery"].slice(0, CARD_GENRE_LIMIT));
  });

  it("shows a badge counting the Genres that don't fit", () => {
    renderCard(genres("Horror", "Crime", "Fantasy", "Thriller"));

    expect(screen.getByText("+2")).toBeInTheDocument();
  });

  it("omits the hidden-Genre count when every Genre fits", () => {
    renderCard(genres("Horror", "Crime"));

    expect(screen.queryByText(/^\+\d+$/)).not.toBeInTheDocument();
  });

  it("shows no Genre badges unless showGenres is set", () => {
    renderCard(genres("Horror"), false);

    expect(screen.queryByText("Horror")).not.toBeInTheDocument();
  });

  it("labels the Genre list with every Genre name, including hidden ones", () => {
    renderCard(genres("Horror", "Crime", "Fantasy"));

    expect(screen.getByRole("list", { name: "Genres: Crime, Fantasy, Horror" })).toBeInTheDocument();
  });

  it("keeps the Genre row for a book without Genres", () => {
    renderCard([]);

    expect(screen.getByTestId("genre-row")).toBeInTheDocument();
  });
});
