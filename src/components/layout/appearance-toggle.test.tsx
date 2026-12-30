import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AppearanceToggle from "./appearance-toggle";

const setTheme = vi.fn();
let resolvedTheme = "light";

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme, setTheme }),
}));

describe("AppearanceToggle", () => {
  beforeEach(() => {
    setTheme.mockReset();
  });

  it("switches to dark Appearance when clicked in light Appearance", async () => {
    resolvedTheme = "light";
    render(<AppearanceToggle />);
    await userEvent.click(screen.getByRole("button", { name: "Toggle Appearance" }));
    expect(setTheme).toHaveBeenCalledWith("dark");
  });

  it("switches to light Appearance when clicked in dark Appearance", async () => {
    resolvedTheme = "dark";
    render(<AppearanceToggle />);
    await userEvent.click(screen.getByRole("button", { name: "Toggle Appearance" }));
    expect(setTheme).toHaveBeenCalledWith("light");
  });
});
