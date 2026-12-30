import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { createFakeBook } from "@/lib/test-utils";

import ReadingStatusDialog from "./reading-status-dialog";

vi.mock("@/trpc/client", () => {
  const useMutation = (): { mutate: () => void; isPending: boolean } => ({
    mutate: vi.fn(),
    isPending: false,
  });
  return {
    trpc: {
      useUtils: () => ({}),
      book: {
        updateReadingStatus: { useMutation },
        updatePageCount: { useMutation },
        updateRating: { useMutation },
      },
    },
  };
});

async function openDialog(status: "READ" | "READING"): Promise<void> {
  render(<ReadingStatusDialog book={createFakeBook({ status })} />);
  await userEvent.click(screen.getByRole("button"));
}

describe("ReadingStatusDialog", () => {
  // jsdom has no SVG layout; the star rating shown for READ books measures its SVG.
  beforeAll(() => {
    Object.defineProperty(SVGElement.prototype, "getBBox", {
      configurable: true,
      value: () => new DOMRect(0, 0, 0, 0),
    });
  });

  it("does not offer DNF for a READ book", async () => {
    await openDialog("READ");

    expect(screen.getByRole("radio", { name: "Reading" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "DNF" })).not.toBeInTheDocument();
  });

  it("offers DNF for a book that is being read", async () => {
    await openDialog("READING");

    expect(screen.getByRole("radio", { name: "DNF" })).toBeInTheDocument();
  });
});
