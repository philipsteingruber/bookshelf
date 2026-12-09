import { skipToken } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockUseQueryReturn } from "@/lib/test-utils";
import { trpc } from "@/trpc/client";

import ReviewBanner from "./review-banner";

vi.mock("@/hooks/ui", () => ({ useTimezone: () => "UTC" }));

vi.mock("@/trpc/client", () => ({
  trpc: {
    yearInReview: {
      getEligibleYears: {
        useQuery: vi.fn(),
      },
    },
  },
}));

describe("ReviewBanner", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(trpc.yearInReview.getEligibleYears.useQuery).mockReturnValue(
      createMockUseQueryReturn({ data: undefined }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("skips the eligible-years query outside December and January", () => {
    vi.useFakeTimers({ now: new Date("2026-11-15T12:00:00Z"), toFake: ["Date"] });

    render(<ReviewBanner />);

    expect(trpc.yearInReview.getEligibleYears.useQuery).toHaveBeenCalledWith(skipToken);
  });

  it("runs the eligible-years query in December", () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T12:00:00Z"), toFake: ["Date"] });

    render(<ReviewBanner />);

    expect(trpc.yearInReview.getEligibleYears.useQuery).not.toHaveBeenCalledWith(skipToken);
  });

  it("links to the seasonal year's review when that year is eligible", () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T12:00:00Z"), toFake: ["Date"] });
    vi.mocked(trpc.yearInReview.getEligibleYears.useQuery).mockReturnValue(
      createMockUseQueryReturn({ data: { years: [2026, 2025], currentYear: 2026 } }),
    );

    render(<ReviewBanner />);

    expect(screen.getByRole("link", { name: /view review/i })).toHaveAttribute("href", "/year-in-review/2026");
  });

  it("hides the banner when the seasonal year has no review", () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T12:00:00Z"), toFake: ["Date"] });
    vi.mocked(trpc.yearInReview.getEligibleYears.useQuery).mockReturnValue(
      createMockUseQueryReturn({ data: { years: [2025], currentYear: 2026 } }),
    );

    render(<ReviewBanner />);

    expect(screen.queryByRole("link", { name: /view review/i })).toBeNull();
  });
});
