import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";

import { ReadingCalendarDayCell } from "./reading-calendar-day-cell";

const readingDay = {
  date: "2026-02-04",
  pages: 30,
  level: 4 as const,
  books: [{ id: 1, title: "Dune", pages: 30 }],
};

const renderReadingDay = (): void => {
  render(<ReadingCalendarDayCell date={readingDay.date} day={readingDay} isFuture={false} cell={<span />} />);
};

const dayButton = (): HTMLElement => screen.getByRole("button", { name: /Wednesday 4 February 2026/ });

describe("ReadingCalendarDayCell", () => {
  beforeAll(() => {
    // Radix measures the popover's anchor, which jsdom can't do
    globalThis.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  });

  it("labels the day with its date and Pages Read", () => {
    renderReadingDay();

    expect(dayButton()).toHaveAccessibleName("Wednesday 4 February 2026: 30 pages read. Dune, 30 pages.");
  });

  it("shows the day's books when hovered with a mouse", async () => {
    renderReadingDay();

    await userEvent.hover(dayButton());

    expect(await screen.findByText("Dune")).toBeInTheDocument();
  });

  it("hides the day's detail when the mouse leaves", async () => {
    renderReadingDay();
    await userEvent.hover(dayButton());
    await screen.findByText("Dune");

    await userEvent.unhover(dayButton());

    expect(screen.queryByText("Dune")).not.toBeInTheDocument();
  });

  it("shows the day's books when tapped on a touch screen", async () => {
    const user = userEvent.setup();
    renderReadingDay();

    await user.pointer({ keys: "[TouchA]", target: dayButton() });

    expect(await screen.findByText("Dune")).toBeInTheDocument();
  });

  it("dismisses the tapped day's detail when tapping elsewhere", async () => {
    const user = userEvent.setup();
    renderReadingDay();
    await user.pointer({ keys: "[TouchA]", target: dayButton() });
    await screen.findByText("Dune");

    await user.pointer({ keys: "[TouchA]", target: document.body });

    expect(screen.queryByText("Dune")).not.toBeInTheDocument();
  });

  it("shows no reading for a day without reading", async () => {
    render(<ReadingCalendarDayCell date="2026-02-05" day={null} isFuture={false} cell={<span />} />);

    await userEvent.hover(screen.getByRole("button", { name: /Thursday 5 February 2026/ }));

    expect(await screen.findByText("No reading")).toBeInTheDocument();
  });
});
