import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { BooksPerMonth } from "@/lib/reading";

import BooksPerMonthChart from "./books-per-month-chart";

const booksPerMonth = (lastYearHasBooks: boolean): BooksPerMonth => ({
  year: 2026,
  lastYearHasBooks,
  months: Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    thisYear: index === 0 ? 2 : 0,
    lastYear: lastYearHasBooks && index === 0 ? 3 : 0,
    isCurrentMonth: index === 2,
  })),
});

describe("BooksPerMonthChart", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("compares this year with last year in the accessible table", () => {
    render(<BooksPerMonthChart booksPerMonth={booksPerMonth(true)} isPending={false} />);

    expect(screen.getByRole("row", { name: "Jan 2 3" })).toBeTruthy();
  });

  it("hides last year's series when last year has no Finished Books", () => {
    render(<BooksPerMonthChart booksPerMonth={booksPerMonth(false)} isPending={false} />);

    expect(screen.queryByRole("columnheader", { name: "2025" })).toBeNull();
  });

  it("marks the current month as partial in the accessible table", () => {
    render(<BooksPerMonthChart booksPerMonth={booksPerMonth(true)} isPending={false} />);

    expect(screen.getByRole("row", { name: "Mar (so far) 0 0" })).toBeTruthy();
  });
});
