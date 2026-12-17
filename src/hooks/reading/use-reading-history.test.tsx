import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useReadingHistory } from "@/hooks/reading/use-reading-history";
import { createFakeReadingProgress, createMockUseQueryReturn } from "@/lib/test-utils";
import { trpc } from "@/trpc/client";

vi.mock("@/trpc/client", () => ({
  trpc: { readingProgress: { getProgressHistory: { useQuery: vi.fn() } } },
}));

const mockHistory = (): void => {
  vi.mocked(trpc.readingProgress.getProgressHistory.useQuery).mockReturnValue(
    createMockUseQueryReturn({
      data: {
        readingProgressHistory: [
          createFakeReadingProgress({ id: "read", progress: 30, createdAt: new Date("2025-03-01T12:00:00Z") }),
          createFakeReadingProgress({
            id: "abandoned",
            progress: 30,
            kind: "ABANDONMENT",
            createdAt: new Date("2025-03-05T12:00:00Z"),
          }),
        ],
      },
    }),
  );
};

describe("useReadingHistory", () => {
  it("keeps Abandonment entries in the full history", () => {
    mockHistory();

    const { result } = renderHook(() => useReadingHistory(1));

    expect(result.current.result.map((entry) => entry.id)).toEqual(["read", "abandoned"]);
  });

  it("leaves Abandonment entries out of the current attempt's progress", () => {
    mockHistory();

    const { result } = renderHook(() => useReadingHistory(1));

    expect(result.current.attemptProgress.map((entry) => entry.id)).toEqual(["read"]);
  });

  it("leaves progress logged before the latest Restart out of the current attempt's progress", () => {
    vi.mocked(trpc.readingProgress.getProgressHistory.useQuery).mockReturnValue(
      createMockUseQueryReturn({
        data: {
          readingProgressHistory: [
            createFakeReadingProgress({ id: "earlier", progress: 60, createdAt: new Date("2025-03-01T12:00:00Z") }),
            createFakeReadingProgress({
              id: "restart",
              progress: 0,
              kind: "RESTART",
              createdAt: new Date("2025-04-01T12:00:00Z"),
            }),
            createFakeReadingProgress({ id: "again", progress: 10, createdAt: new Date("2025-04-03T12:00:00Z") }),
          ],
        },
      }),
    );

    const { result } = renderHook(() => useReadingHistory(1));

    expect(result.current.attemptProgress.map((entry) => entry.id)).toEqual(["again"]);
  });
});
