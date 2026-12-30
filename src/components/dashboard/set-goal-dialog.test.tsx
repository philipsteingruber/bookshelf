import { TRPCClientError } from "@trpc/client";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SetGoalDialog from "./set-goal-dialog";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const onOpenChange = vi.fn();

const saveGoalWithFailure = async (): Promise<void> => {
  const onSave = vi.fn().mockRejectedValue(new TRPCClientError("Failed to fetch"));
  render(<SetGoalDialog open onOpenChange={onOpenChange} currentGoal={20} onSave={onSave} isSaving={false} />);

  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(toast.error).toHaveBeenCalled());
};

describe("SetGoalDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("tells the reader when saving the goal fails", async () => {
    await saveGoalWithFailure();

    expect(toast.error).toHaveBeenCalledWith("Network error. Please check your connection and try again.");
  });

  it("stays open when saving the goal fails", async () => {
    await saveGoalWithFailure();

    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
