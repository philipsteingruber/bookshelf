import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeBook } from "@/lib/test-utils";
import { trpc } from "@/trpc/client";
import type { AppRouter } from "@/trpc/routers/_app";

import ProgressForm from "./progress-form";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const requestedPaths: string[] = [];

let updateFails = false;

/** Answers every request locally: a progress update comes back as a finished book, or fails when `updateFails` is set. */
const finishedBookLink: TRPCLink<AppRouter> =
  () =>
  ({ op }) =>
    observable((observer) => {
      requestedPaths.push(op.path);
      if (updateFails && op.path === "readingProgress.createReadingProgressInstance") {
        observer.error(new TRPCClientError("Failed to fetch"));
        return;
      }
      const data =
        op.path === "readingProgress.createReadingProgressInstance" ? { updatedBook: { status: "READ" } } : null;
      observer.next({ result: { type: "data", data } });
      observer.complete();
    });

const ReadingGoalReader = (): React.ReactElement => {
  const { isSuccess } = trpc.user.getReadingGoal.useQuery();
  return <p>{isSuccess ? "Goal loaded" : "Goal loading"}</p>;
};

// The real tRPC client, not a mock: a mocked useUtils would hide a hook called outside render.
const renderCard = (): void => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const trpcClient = trpc.createClient({ links: [finishedBookLink] });

  render(
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <ReadingGoalReader />
        <ProgressForm book={createFakeBook({ status: "READING", progress: 90 })} />
      </QueryClientProvider>
    </trpc.Provider>,
  );
};

const finishBook = (): void => {
  fireEvent.change(screen.getByLabelText("Progress (%)"), { target: { value: "100" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
};

const goalRequests = (): number => requestedPaths.filter((path) => path === "user.getReadingGoal").length;

describe("ProgressForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requestedPaths.length = 0;
    updateFails = false;
  });

  it("tells the reader when the update fails", async () => {
    updateFails = true;
    renderCard();

    finishBook();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Network error. Please check your connection and try again."),
    );
  });

  it("confirms the update when it finishes the book", async () => {
    renderCard();

    finishBook();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Successfully updated reading progress."));
  });

  it("clears the comment when the update finishes the book", async () => {
    renderCard();
    fireEvent.change(screen.getByLabelText("Comments"), { target: { value: "What an ending" } });

    finishBook();

    await waitFor(() => expect(screen.getByLabelText("Comments")).toHaveValue(""));
  });

  it("refetches the reading goal when the update finishes the book", async () => {
    renderCard();
    await screen.findByText("Goal loaded");
    expect(goalRequests()).toBe(1);

    finishBook();

    await waitFor(() => expect(goalRequests()).toBe(2));
  });
});
