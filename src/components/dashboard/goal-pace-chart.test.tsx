import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GoalPace } from "@/lib/reading";

import GoalPaceChart from "./goal-pace-chart";

const goalPace = (goal: number): GoalPace => ({
  year: 2026,
  goal,
  today: "2026-01-03",
  finishedDays: [{ date: "2026-01-02", finished: 2 }],
});

describe("GoalPaceChart", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists the days the count changed with their expected count in the accessible table", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    render(<GoalPaceChart goalPace={goalPace(12)} isPending={false} />);

    expect(screen.getByRole("row", { name: "Jan 2 2 0.1" })).toBeTruthy();
  });
});
