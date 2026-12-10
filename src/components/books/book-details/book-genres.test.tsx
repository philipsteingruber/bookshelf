import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import BookGenres from "./book-genres";

describe("BookGenres", () => {
  it("lists the book's Genres in alphabetical order", () => {
    render(
      <BookGenres
        genres={[
          { name: "Horror", isPrivate: false },
          { name: "Fantasy", isPrivate: true },
        ]}
      />,
    );
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["Fantasy", "Horror"]);
  });

  it("renders nothing for a book without Genres", () => {
    const { container } = render(<BookGenres genres={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
