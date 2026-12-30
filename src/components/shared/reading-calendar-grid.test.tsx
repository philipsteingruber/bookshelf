import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";

import { ReadingCalendarGrid } from "./reading-calendar-grid";

const readingDay = {
  date: "2026-02-04",
  pages: 30,
  level: 4 as const,
  books: [{ id: 1, title: "Dune", pages: 30 }],
};

/** 2026's calendar with one reading day, explored on 6 March. */
const renderInteractiveGrid = (): void => {
  render(<ReadingCalendarGrid year={2026} days={[readingDay]} today="2026-03-06" interactive />);
};

// Looked up by label, not role: a role query works out the role and name of all 365 day buttons,
// which takes ten times as long and timed tests out on a busy machine. Every labelled day is a button.
const dayButton = (name: RegExp): HTMLElement => screen.getByLabelText(name);
const readingDayButton = (): HTMLElement => dayButton(/Wednesday 4 February 2026/);

describe("ReadingCalendarGrid", () => {
  beforeAll(() => {
    // Radix measures the popover's anchor, which jsdom can't do
    globalThis.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
  });

  describe("day detail", () => {
    it("names the tab stop day with its full detail", async () => {
      render(<ReadingCalendarGrid year={2025} days={[{ ...readingDay, date: "2025-02-04" }]} interactive />);

      expect(dayButton(/Tuesday 4 February 2025/)).toHaveAccessibleName(
        "Tuesday 4 February 2025: 30 pages read. Dune, 30 pages.",
      );
    });

    it("shows the day's books when hovered with a mouse", async () => {
      renderInteractiveGrid();

      await userEvent.hover(readingDayButton());

      expect(await screen.findByText("Dune")).toBeInTheDocument();
    });

    it("hides the day's detail when the mouse leaves", async () => {
      renderInteractiveGrid();
      await userEvent.hover(readingDayButton());
      await screen.findByText("Dune");

      await userEvent.unhover(readingDayButton());

      expect(screen.queryByText("Dune")).not.toBeInTheDocument();
    });

    it("shows the day's books when tapped on a touch screen", async () => {
      const user = userEvent.setup();
      renderInteractiveGrid();

      await user.pointer({ keys: "[TouchA]", target: readingDayButton() });

      expect(await screen.findByText("Dune")).toBeInTheDocument();
    });

    it("dismisses the tapped day's detail when tapping elsewhere", async () => {
      const user = userEvent.setup();
      renderInteractiveGrid();
      await user.pointer({ keys: "[TouchA]", target: readingDayButton() });
      await screen.findByText("Dune");

      await user.pointer({ keys: "[TouchA]", target: document.body });

      expect(screen.queryByText("Dune")).not.toBeInTheDocument();
    });

    it("shows no reading for a past day without reading", async () => {
      renderInteractiveGrid();

      await userEvent.hover(dayButton(/Thursday 5 February 2026/));

      expect(await screen.findByText("No reading")).toBeInTheDocument();
    });

    it("opens the focused day's detail on Enter", async () => {
      const user = userEvent.setup();
      renderInteractiveGrid();
      await user.click(readingDayButton());
      // A mouse click leaves the detail to hovering, so close what the hover opened first
      await user.unhover(readingDayButton());

      await user.keyboard("{Enter}");

      expect(await screen.findByText("Dune")).toBeInTheDocument();
    });

    it("closes the day's detail on Escape", async () => {
      const user = userEvent.setup();
      renderInteractiveGrid();
      await user.pointer({ keys: "[TouchA]", target: readingDayButton() });
      await screen.findByText("Dune");

      await user.keyboard("{Escape}");

      expect(screen.queryByText("Dune")).not.toBeInTheDocument();
    });
  });

  describe("keyboard navigation", () => {
    it("gives the grid a single tab stop", () => {
      renderInteractiveGrid();

      const tabStops = screen.getAllByRole("button").filter((button) => button.tabIndex === 0);

      expect(tabStops).toHaveLength(1);
    });

    it("puts the tab stop on today for the current year", async () => {
      const user = userEvent.setup();
      renderInteractiveGrid();

      await user.tab();

      expect(dayButton(/Friday 6 March 2026/)).toHaveFocus();
    });

    it("puts the tab stop on the last reading day of a past year", async () => {
      const user = userEvent.setup();
      render(
        <ReadingCalendarGrid
          year={2025}
          days={[
            { date: "2025-02-04", pages: 10, level: 1 },
            { date: "2025-05-20", pages: 20, level: 4 },
          ]}
          interactive
        />,
      );

      await user.tab();

      expect(dayButton(/Tuesday 20 May 2025/)).toHaveFocus();
    });

    it("moves focus to the next week on the right arrow", async () => {
      const user = userEvent.setup();
      renderInteractiveGrid();
      await user.click(readingDayButton());

      await user.keyboard("{ArrowRight}");

      expect(dayButton(/Wednesday 11 February 2026/)).toHaveFocus();
    });

    it("moves the tab stop along with focus", async () => {
      const user = userEvent.setup();
      renderInteractiveGrid();
      await user.click(readingDayButton());

      await user.keyboard("{ArrowDown}");

      expect(dayButton(/Thursday 5 February 2026/)).toHaveAttribute("tabindex", "0");
    });

    it("leaves days not yet come out of reach", () => {
      renderInteractiveGrid();

      expect(screen.queryByRole("button", { name: /Saturday 7 March 2026/ })).not.toBeInTheDocument();
    });
  });

  it("renders nothing focusable without interactive", () => {
    render(<ReadingCalendarGrid year={2026} days={[readingDay]} today="2026-03-06" fit="width" />);

    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
