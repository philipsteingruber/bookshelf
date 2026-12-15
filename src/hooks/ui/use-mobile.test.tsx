import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useIsMobile } from "./use-mobile";

type ChangeListener = () => void;

let listeners: ChangeListener[] = [];

function setWindowWidth(width: number): void {
  Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
}

function fireMediaQueryChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

describe("useIsMobile", () => {
  beforeEach(() => {
    listeners = [];
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        addEventListener: (_event: string, listener: ChangeListener) => {
          listeners.push(listener);
        },
        removeEventListener: (_event: string, listener: ChangeListener) => {
          listeners = listeners.filter((l) => l !== listener);
        },
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports mobile when the window is narrower than the breakpoint", () => {
    setWindowWidth(500);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(true);
  });

  it("reports desktop when the window is at least as wide as the breakpoint", () => {
    setWindowWidth(1024);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
  });

  it("updates when the media query reports a width change", () => {
    setWindowWidth(1024);
    const { result } = renderHook(() => useIsMobile());

    act(() => {
      setWindowWidth(500);
      fireMediaQueryChange();
    });

    expect(result.current).toBe(true);
  });

  it("stops listening for width changes after unmounting", () => {
    setWindowWidth(1024);
    const { unmount } = renderHook(() => useIsMobile());
    unmount();
    expect(listeners).toHaveLength(0);
  });
});
