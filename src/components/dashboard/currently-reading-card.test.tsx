import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TRPCClientError, type TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { withEffectivePrivacy } from "@/lib/book";
import { createFakeBook } from "@/lib/test-utils";
import { trpc } from "@/trpc/client";
import type { AppRouter } from "@/trpc/routers/_app";

import CurrentlyReadingCard from "./currently-reading-card";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

let updateFails = false;

/** Answers every request locally; a progress update fails when `updateFails` is set. */
const progressLink: TRPCLink<AppRouter> =
  () =>
  ({ op }) =>
    observable((observer) => {
      if (op.path === "readingProgress.createReadingProgressInstance") {
        if (updateFails) {
          setTimeout(() => observer.error(new TRPCClientError("Update failed")), 50);
          return;
        }
        observer.next({ result: { type: "data", data: { updatedBook: { status: "READING" } } } });
      } else {
        observer.next({ result: { type: "data", data: null } });
      }
      observer.complete();
    });

const openProgressDialog = (): void => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const trpcClient = trpc.createClient({ links: [progressLink] });

  render(
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <CurrentlyReadingCard book={withEffectivePrivacy(createFakeBook({ status: "READING", progress: 40 }))} />
      </QueryClientProvider>
    </trpc.Provider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Update reading progress" }));
};

const submitProgress = (percentage: string): void => {
  fireEvent.change(screen.getByLabelText("Progress (%)"), { target: { value: percentage } });
  fireEvent.click(screen.getByRole("button", { name: "Submit" }));
};

describe("CurrentlyReadingCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateFails = false;
  });

  it("offers the progress form in the dialog its pencil button opens", () => {
    openProgressDialog();

    expect(screen.getByLabelText("Progress (%)")).toBeInTheDocument();
  });

  it("closes the dialog once the update is saved", async () => {
    openProgressDialog();

    submitProgress("50");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the entered progress on screen when the update fails", async () => {
    updateFails = true;
    openProgressDialog();

    submitProgress("50");
    // The button is a spinner while the update runs, so its label going and coming back means the update has ended.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument());
    await screen.findByRole("button", { name: "Submit" });

    expect(screen.getByLabelText("Progress (%)")).toHaveValue(50);
  });
});
