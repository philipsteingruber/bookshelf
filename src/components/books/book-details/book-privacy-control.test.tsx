import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { withEffectivePrivacy } from "@/lib/book";
import { createFakeBook } from "@/lib/test-utils";

import BookPrivacyControl from "./book-privacy-control";

vi.mock("@/trpc/client", () => ({
  trpc: {
    useUtils: () => ({}),
    book: { setPrivacy: { useMutation: () => ({ mutate: vi.fn(), isPending: false, variables: undefined }) } },
  },
}));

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
});
