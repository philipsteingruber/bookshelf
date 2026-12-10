import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { THEME_STORAGE_KEY } from "@/lib/theme/themes";

import ThemeSetting from "./theme-setting";

const openSetting = async (): Promise<void> => {
  render(<ThemeSetting />);
  await userEvent.click(screen.getByRole("button", { name: "Theme" }));
};

describe("ThemeSetting", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  it("marks the root element with the chosen Theme", async () => {
    await openSetting();
    await userEvent.click(screen.getByRole("radio", { name: "Paper & ink" }));

    expect(document.documentElement).toHaveAttribute("data-theme", "paper-ink");
  });

  it("remembers the chosen Theme on this device after a reload", async () => {
    await openSetting();
    await userEvent.click(screen.getByRole("radio", { name: "Paper & ink" }));
    cleanup();
    document.documentElement.removeAttribute("data-theme");

    await openSetting();

    expect(screen.getByRole("radio", { name: "Paper & ink" })).toBeChecked();
  });

  it("falls back to Classic when no Theme is stored on this device", async () => {
    await openSetting();

    expect(screen.getByRole("radio", { name: "Classic" })).toBeChecked();
  });

  it("falls back to Classic when the stored Theme is no longer offered", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, "retired-theme");

    await openSetting();

    expect(screen.getByRole("radio", { name: "Classic" })).toBeChecked();
  });
});
