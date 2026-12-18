import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { GoalPace } from "@/lib/reading";

import GoalPaceChart from "./goal-pace-chart";

const goalPace = (goal: number | null): GoalPace => ({
  year: 2026,
  goal,
  points: [
    { date: "2026-01-01", finished: 0, expected: goal === null ? null : 1 },
    { date: "2026-01-02", finished: 2, expected: goal === null ? null : 2 },
    { date: "2026-01-03", finished: null, expected: goal === null ? null : 3 },
  ],
});

describe("GoalPaceChart", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for a goal when none is set for the year", () => {
    render(<GoalPaceChart goalPace={goalPace(null)} isPending={false} onSetGoal={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Set a goal" })).toBeTruthy();
  });

  it("opens the set-goal dialog from the prompt", async () => {
    const onSetGoal = vi.fn();
    render(<GoalPaceChart goalPace={goalPace(null)} isPending={false} onSetGoal={onSetGoal} />);

    await userEvent.click(screen.getByRole("button", { name: "Set a goal" }));

    expect(onSetGoal).toHaveBeenCalledOnce();
  });

  it("shows no prompt while the series is loading", () => {
    render(<GoalPaceChart goalPace={undefined} isPending onSetGoal={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "Set a goal" })).toBeNull();
  });

  it("lists the days the count changed with their expected count in the accessible table", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    render(<GoalPaceChart goalPace={goalPace(12)} isPending={false} onSetGoal={vi.fn()} />);

    expect(screen.getByRole("row", { name: "Jan 2 2 2" })).toBeTruthy();
  });
});
