import { act, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { SHOW_PRIVATE_BOOKS_STORAGE_KEY, useShowPrivateBooks } from "./use-show-private-books";

describe("useShowPrivateBooks", () => {
  afterEach(() => localStorage.clear());

  it("hides Private Books when this browser has no stored choice", () => {
    const { result } = renderHook(() => useShowPrivateBooks());

    expect(result.current.showPrivateBooks).toBe(false);
  });

  it("shows Private Books when this browser stored the choice to show them", () => {
    localStorage.setItem(SHOW_PRIVATE_BOOKS_STORAGE_KEY, "true");

    const { result } = renderHook(() => useShowPrivateBooks());

    expect(result.current.showPrivateBooks).toBe(true);
  });

  it("shows Private Books once the toggle is switched on", () => {
    const { result } = renderHook(() => useShowPrivateBooks());

    act(() => result.current.setShowPrivateBooks(true));

    expect(result.current.showPrivateBooks).toBe(true);
  });

  it("remembers the toggle in this browser for the next visit", () => {
    const { result, unmount } = renderHook(() => useShowPrivateBooks());
    act(() => result.current.setShowPrivateBooks(true));
    unmount();

    const { result: nextVisit } = renderHook(() => useShowPrivateBooks());

    expect(nextVisit.current.showPrivateBooks).toBe(true);
  });

  it("keeps the server-rendered first render hidden even when showing is stored", () => {
    localStorage.setItem(SHOW_PRIVATE_BOOKS_STORAGE_KEY, "true");
    const Probe = (): React.ReactElement => <span>{String(useShowPrivateBooks().showPrivateBooks)}</span>;

    expect(renderToString(<Probe />)).toBe("<span>false</span>");
  });
});
