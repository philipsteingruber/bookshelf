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

  it("leaves Genre names untruncated when the list isn't capped", () => {
    const { container } = render(<BookGenres genres={[{ name: "Historical Fiction", isPrivate: false }]} />);
    expect(container.querySelector(".truncate")).not.toBeInTheDocument();
  });

  it("keeps an uncapped list free to wrap onto several lines", () => {
    render(<BookGenres genres={[{ name: "Horror", isPrivate: false }]} />);
    expect(screen.getByRole("list")).toHaveClass("flex-wrap");
  });

  it("keeps a capped list on a single line", () => {
    render(<BookGenres genres={[{ name: "Horror", isPrivate: false }]} max={2} />);
    expect(screen.getByRole("list")).toHaveClass("flex-nowrap");
  });
});
