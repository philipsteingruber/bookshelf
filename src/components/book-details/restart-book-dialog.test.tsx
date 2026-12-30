import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { ReadStatus } from "@/generated/prisma/enums";
import { createFakeBook } from "@/lib/test-utils";

import RestartBookDialog from "./restart-book-dialog";

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("@/trpc/client", () => ({
  trpc: {
    useUtils: () => ({ invalidate: vi.fn() }),
    book: { restartBook: { useMutation: () => ({ mutate, isPending: false }) } },
  },
}));

const renderFor = (status: ReadStatus): void => {
  render(<RestartBookDialog book={createFakeBook({ id: 7, status })} />);
};

describe("RestartBookDialog", () => {
  it("offers a Restart for a DNF book", () => {
    renderFor("DNF");

    expect(screen.getByRole("button", { name: "Restart" })).toBeInTheDocument();
  });

  it("offers no Restart for a READ book", () => {
    renderFor("READ");

    expect(screen.queryByRole("button", { name: "Restart" })).not.toBeInTheDocument();
  });

  it("explains that the earlier reading keeps counting before restarting", async () => {
    renderFor("DNF");

    await userEvent.click(screen.getByRole("button", { name: "Restart" }));

    expect(screen.getByRole("alertdialog")).toHaveTextContent(/keeps counting/);
  });

  it("restarts the book once the Restart is confirmed", async () => {
    renderFor("DNF");

    await userEvent.click(screen.getByRole("button", { name: "Restart" }));
    await userEvent.click(screen.getByRole("button", { name: "Restart book" }));

    expect(mutate).toHaveBeenCalledWith({ bookId: 7 });
  });
});
