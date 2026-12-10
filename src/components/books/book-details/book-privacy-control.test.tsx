import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { withEffectivePrivacy } from "@/lib/book";
import { createFakeBook } from "@/lib/test-utils";

import BookPrivacyControl from "./book-privacy-control";

const { mockInvalidate, mutationOptions } = vi.hoisted(() => ({
  mockInvalidate: vi.fn(),
  mutationOptions: { current: undefined as { onSuccess?: (data: { privacyMode: "PRIVATE" }) => void } | undefined },
}));

vi.mock("@/trpc/client", () => ({
  trpc: {
    useUtils: () => ({ invalidate: mockInvalidate }),
    book: {
      setPrivacy: {
        useMutation: (options: typeof mutationOptions.current) => {
          mutationOptions.current = options;
          return { mutate: vi.fn(), isPending: false, variables: undefined };
        },
      },
    },
  },
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe("BookPrivacyControl", () => {
  it("names the Private Genre that made an Automatic book private", () => {
    const book = withEffectivePrivacy(
      createFakeBook({
        privacyMode: "AUTOMATIC",
        genres: [
          { name: "Fantasy", isPrivate: false },
          { name: "Erotica", isPrivate: true },
        ],
      }),
    );

    render(<BookPrivacyControl book={book} />);

    expect(screen.getByText(/Private Genre "Erotica"/)).toBeInTheDocument();
  });

  it("names no Private Genre for a book marked Public despite having one", () => {
    const book = withEffectivePrivacy(
      createFakeBook({ privacyMode: "PUBLIC", genres: [{ name: "Erotica", isPrivate: true }] }),
    );

    render(<BookPrivacyControl book={book} />);

    expect(screen.queryByText(/Erotica/)).not.toBeInTheDocument();
  });

  it("refetches every query once a privacy change is saved", () => {
    render(<BookPrivacyControl book={withEffectivePrivacy(createFakeBook())} />);

    mutationOptions.current?.onSuccess?.({ privacyMode: "PRIVATE" });

    expect(mockInvalidate).toHaveBeenCalledWith();
  });
});
