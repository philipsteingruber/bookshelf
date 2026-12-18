import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { WeeklyPages } from "@/lib/reading";

import WeeklyPagesChart from "./weekly-pages-chart";

const week = (weekStart: string, pages: number): WeeklyPages => ({
  weekStart,
  pages,
  isCurrentWeek: false,
  rollingAverage: null,
});

describe("WeeklyPagesChart", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the empty state when no week has reading", () => {
    render(<WeeklyPagesChart weeks={[week("2026-03-02", 0), week("2026-03-09", 0)]} isPending={false} />);

    expect(screen.getByText("No reading in the last 12 weeks.")).toBeTruthy();
  });

  it("shows no empty state while the weeks are loading", () => {
    render(<WeeklyPagesChart weeks={undefined} isPending />);

    expect(screen.queryByText("No reading in the last 12 weeks.")).toBeNull();
  });

  it("lists every week's pages in the accessible table when there is reading", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    render(<WeeklyPagesChart weeks={[week("2026-03-02", 40), week("2026-03-09", 0)]} isPending={false} />);

    expect(screen.getByRole("cell", { name: "40" })).toBeTruthy();
  });
});
