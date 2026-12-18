import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useDialogState } from "./use-dialog-state";

describe("useDialogState", () => {
  describe("Initial state and basic operations", () => {
    it("returns isOpen as false initially", () => {
      const { result } = renderHook(() => useDialogState());

      expect(result.current.isOpen).toBe(false);
    });
  });

  describe("onClose callback", () => {
    it("calls onClose callback when dialog closes", () => {
      const onClose = vi.fn();
      const { result } = renderHook(() => useDialogState({ onClose }));

      // Open the dialog
      act(() => {
        result.current.handleOpenChange(true);
      });

      expect(onClose).not.toHaveBeenCalled();

      // Close the dialog
      act(() => {
        result.current.handleOpenChange(false);
      });

      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe("preventClose option", () => {
    it("prevents closing when preventClose is true", () => {
      const { result } = renderHook(() => useDialogState({ preventClose: true }));

      // Open the dialog
      act(() => {
        result.current.handleOpenChange(true);
      });

      expect(result.current.isOpen).toBe(true);

      // Try to close - should be prevented
      act(() => {
        result.current.handleOpenChange(false);
      });

      expect(result.current.isOpen).toBe(true);
    });

    it("allows opening even when preventClose is true", () => {
      const { result } = renderHook(() => useDialogState({ preventClose: true }));

      act(() => {
        result.current.handleOpenChange(true);
      });

      expect(result.current.isOpen).toBe(true);
    });

    it("allows closing when preventClose is false (default behavior)", () => {
      const { result } = renderHook(() => useDialogState());

      // Open the dialog
      act(() => {
        result.current.handleOpenChange(true);
      });

      expect(result.current.isOpen).toBe(true);

      // Close the dialog - should work with default preventClose: false
      act(() => {
        result.current.handleOpenChange(false);
      });

      expect(result.current.isOpen).toBe(false);
    });
  });
});
