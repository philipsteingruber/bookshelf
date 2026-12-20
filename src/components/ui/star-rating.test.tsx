import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { StarRating } from "./star-rating";

describe("StarRating", () => {
  it("rates a half star from the left half of a star", async () => {
    const onChange = vi.fn();
    render(<StarRating value={null} onChange={onChange} />);

    await userEvent.click(screen.getByRole("radio", { name: "4.5 stars" }));

    expect(onChange).toHaveBeenCalledWith(4.5);
  });

  it("clears the rating when the current rating is chosen again", async () => {
    const onChange = vi.fn();
    render(<StarRating value={4.5} onChange={onChange} />);

    await userEvent.click(screen.getByRole("radio", { name: "4.5 stars" }));

    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("raises the rating by a half star with the right arrow key", async () => {
    const onChange = vi.fn();
    render(<StarRating value={4} onChange={onChange} />);

    screen.getByRole("radio", { name: "4 stars" }).focus();
    await userEvent.keyboard("{ArrowRight}");

    expect(onChange).toHaveBeenCalledWith(4.5);
  });

  it("keeps the rating at five stars when raised past the top", async () => {
    const onChange = vi.fn();
    render(<StarRating value={5} onChange={onChange} />);

    screen.getByRole("radio", { name: "5 stars" }).focus();
    await userEvent.keyboard("{ArrowRight}");

    expect(onChange).not.toHaveBeenCalled();
  });

  it("describes a read-only half-star rating in its accessible name", () => {
    render(<StarRating value={3.5} onChange={() => {}} readOnly />);

    expect(screen.getByRole("img", { name: "3.5 out of 5 stars" })).toBeInTheDocument();
  });

  it("offers no choices when read-only", () => {
    render(<StarRating value={3.5} onChange={() => {}} readOnly />);

    expect(screen.queryAllByRole("radio")).toEqual([]);
  });
});
