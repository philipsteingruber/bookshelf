import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import BookSummary from "./book-summary";

const LONG_SUMMARY = "A long tale of ships and storms. ".repeat(30).trim();
const SHORT_SUMMARY = "A short tale.";

describe("BookSummary", () => {
  it("clamps a long summary when collapsible", () => {
    render(<BookSummary summary={LONG_SUMMARY} isCollapsible />);

    expect(screen.getByText(LONG_SUMMARY)).toHaveClass("line-clamp-4");
  });

  it("shows the full text after Show more is clicked", () => {
    render(<BookSummary summary={LONG_SUMMARY} isCollapsible />);

    fireEvent.click(screen.getByRole("button", { name: "Show more" }));

    expect(screen.getByText(LONG_SUMMARY)).not.toHaveClass("line-clamp-4");
  });

  it("clamps the text again after Show less is clicked", () => {
    render(<BookSummary summary={LONG_SUMMARY} isCollapsible />);

    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    fireEvent.click(screen.getByRole("button", { name: "Show less" }));

    expect(screen.getByText(LONG_SUMMARY)).toHaveClass("line-clamp-4");
  });

  it("offers no toggle for a summary short enough to show in full", () => {
    render(<BookSummary summary={SHORT_SUMMARY} isCollapsible />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers no toggle for a long summary that is not collapsible", () => {
    render(<BookSummary summary={LONG_SUMMARY} isCollapsible={false} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
