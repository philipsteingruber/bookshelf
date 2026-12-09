import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useProgressValidation } from "@/hooks/book/use-progress-validation";
import { createFakeBook } from "@/lib/test-utils";

describe("useProgressValidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Initial state", () => {
    it("returns book's progress as inputValue initially", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      expect(result.current.inputValue).toBe(book.progress.toString());
    });

    it("returns null error initially", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      expect(result.current.error).toBeNull();
    });

    it("returns isValid as true initially (initial input)", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      expect(result.current.isValid).toBe(true);
    });
  });

  describe("Percentage mode validation", () => {
    it("accepts progress above the current value up to 100%", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      act(() => {
        result.current.handleChange("75");
      });

      expect(result.current.error).toBeNull();
      expect(result.current.isValid).toBe(true);
    });

    it("rejects progress <= current book progress", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      act(() => {
        result.current.handleChange("40");
      });

      expect(result.current.error).not.toBeNull();
      expect(result.current.isValid).toBe(false);
    });

    it("rejects progress above 100%", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      act(() => {
        result.current.handleChange("150");
      });

      expect(result.current.error).not.toBeNull();
      expect(result.current.isValid).toBe(false);
    });

    it("rejects non-numeric input", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      act(() => {
        result.current.handleChange("abc");
      });

      expect(result.current.error).not.toBeNull();
      expect(result.current.isValid).toBe(false);
    });
  });

  describe("Pages mode validation", () => {
    it("accepts valid pages (resulting in higher progress)", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "pages"));

      act(() => {
        result.current.handleChange("150"); // 75% progress
      });

      expect(result.current.error).toBeNull();
      expect(result.current.isValid).toBe(true);
    });

    it("rejects pages > pageCount", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "pages"));

      act(() => {
        result.current.handleChange("250");
      });

      expect(result.current.error).not.toBeNull();
      expect(result.current.isValid).toBe(false);
    });

    it("rejects pages that result in same/lower percentage", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "pages"));

      act(() => {
        result.current.handleChange("80"); // 40% progress, less than current 50%
      });

      expect(result.current.error).not.toBeNull();
      expect(result.current.isValid).toBe(false);
    });
  });

  describe("handleChange", () => {
    it("updates inputValue on change", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      act(() => {
        result.current.handleChange("75");
      });

      expect(result.current.inputValue).toBe("75");
    });
  });

  describe("resetInput", () => {
    it("resets inputValue to empty string", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      act(() => {
        result.current.handleChange("75");
      });
      expect(result.current.inputValue).toBe("75");

      act(() => {
        result.current.resetInput();
      });
      expect(result.current.inputValue).toBe("");
    });
  });

  describe("isValid computation", () => {
    it("returns true when input is not empty and no error", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      act(() => {
        result.current.handleChange("75");
      });

      expect(result.current.isValid).toBe(true);
    });

    it("returns true for initial value", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      expect(result.current.isValid).toBe(true);
    });

    it("returns false when there is an error", () => {
      const book = createFakeBook({ progress: 50, pageCount: 200 });
      const { result } = renderHook(() => useProgressValidation(book, "%"));

      act(() => {
        result.current.handleChange("40"); // Invalid - below current
      });

      expect(result.current.isValid).toBe(false);
    });
  });
});
