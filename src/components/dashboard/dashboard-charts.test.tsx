import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockUseQueryReturn } from "@/lib/test-utils";
import { trpc } from "@/trpc/client";

import DashboardCharts from "./dashboard-charts";

vi.mock("@/trpc/client", () => ({
  trpc: { user: { getDashboardCharts: { useQuery: vi.fn() } } },
}));

vi.mock("./weekly-pages-chart", () => ({
  default: () => <div data-testid="weekly-pages-chart" />,
}));

const setWindowWidth = (width: number): void => {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
};

vi.mock("./goal-pace-chart", () => ({
  default: () => <div data-testid="goal-pace-chart" />,
}));

vi.mock("./books-per-month-chart", () => ({
  default: () => <div data-testid="books-per-month-chart" />,
}));

describe("DashboardCharts", () => {
  beforeEach(() => {
    vi.mocked(trpc.user.getDashboardCharts.useQuery).mockReturnValue(
      createMockUseQueryReturn({
        data: {
          weeklyPages: [],
          goalPace: { year: 2026, goal: null, points: [] },
          booksPerMonth: { year: 2026, lastYearHasBooks: false, months: [] },
        },
      }),
    );
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("sends no chart query below the xl breakpoint, first render included", () => {
    setWindowWidth(1000);

    render(<DashboardCharts includePrivate={false} onSetGoal={vi.fn()} />);

    expect(trpc.user.getDashboardCharts.useQuery).not.toHaveBeenCalled();
  });

  it("renders no charts below the xl breakpoint", () => {
    setWindowWidth(1000);

    render(<DashboardCharts includePrivate={false} onSetGoal={vi.fn()} />);

    expect(screen.queryByTestId("weekly-pages-chart")).toBeNull();
  });

  it("renders the charts from the xl breakpoint up", () => {
    setWindowWidth(1280);

    render(<DashboardCharts includePrivate={false} onSetGoal={vi.fn()} />);

    expect(screen.getByTestId("weekly-pages-chart")).toBeTruthy();
  });

  it("asks for the charts with the private-books choice", () => {
    setWindowWidth(1280);

    render(<DashboardCharts includePrivate onSetGoal={vi.fn()} />);

    expect(trpc.user.getDashboardCharts.useQuery).toHaveBeenCalledWith({ includePrivate: true });
  });

  it("shows the row when the window is widened across xl", () => {
    setWindowWidth(1000);
    render(<DashboardCharts includePrivate={false} onSetGoal={vi.fn()} />);

    act(() => {
      setWindowWidth(1400);
      window.dispatchEvent(new Event("resize"));
    });

    expect(screen.getByTestId("weekly-pages-chart")).toBeTruthy();
  });

  it("hides the row when the window is narrowed across xl", () => {
    setWindowWidth(1400);
    render(<DashboardCharts includePrivate={false} onSetGoal={vi.fn()} />);

    act(() => {
      setWindowWidth(1000);
      window.dispatchEvent(new Event("resize"));
    });

    expect(screen.queryByTestId("weekly-pages-chart")).toBeNull();
  });
});
