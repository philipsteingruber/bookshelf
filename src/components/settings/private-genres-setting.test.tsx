import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import PrivateGenresSetting from "./private-genres-setting";

const { mockSetPrivateGenres, mockGenres } = vi.hoisted(() => ({
  mockSetPrivateGenres: vi.fn(),
  mockGenres: { current: [] as { id: string; name: string; isPrivate: boolean }[] },
}));

vi.mock("@/trpc/client", () => ({
  trpc: {
    useUtils: () => ({ invalidate: vi.fn() }),
    user: {
      getGenres: { useQuery: () => ({ data: { genres: mockGenres.current }, isPending: false }) },
      setPrivateGenres: { useMutation: () => ({ mutate: mockSetPrivateGenres, isPending: false }) },
    },
  },
}));

const openSetting = async (): Promise<void> => {
  render(<PrivateGenresSetting />);
  await userEvent.click(screen.getByRole("button", { name: /private genres/i }));
};

describe("PrivateGenresSetting", () => {
  // jsdom lacks the layout APIs the ShadCN Command list relies on.
  beforeAll(() => {
    globalThis.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    Element.prototype.scrollIntoView = vi.fn();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockGenres.current = [
      { id: "g1", name: "Erotica", isPrivate: false },
      { id: "g2", name: "Fantasy", isPrivate: false },
      { id: "g3", name: "Romance", isPrivate: true },
    ];
  });

  it("saves the Genres already marked private when nothing is changed", async () => {
    await openSetting();
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(mockSetPrivateGenres).toHaveBeenCalledWith({ genreIds: ["g3"] });
  });

  it("adds a Genre picked from the multi-select to the saved Private Genres", async () => {
    await openSetting();
    await userEvent.click(screen.getByRole("combobox"));
    await userEvent.click(screen.getByRole("option", { name: /Erotica/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(mockSetPrivateGenres).toHaveBeenCalledWith({ genreIds: ["g3", "g1"] });
  });

  it("drops a Genre unpicked in the multi-select from the saved Private Genres", async () => {
    await openSetting();
    await userEvent.click(screen.getByRole("combobox"));
    await userEvent.click(screen.getByRole("option", { name: /Romance/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(mockSetPrivateGenres).toHaveBeenCalledWith({ genreIds: [] });
  });
});
