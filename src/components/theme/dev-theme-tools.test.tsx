import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ThemeSetting from "@/components/settings/theme-setting";
import { THEME_STORAGE_KEY, THEMES } from "@/lib/theme/themes";

import DevThemeTools from "./dev-theme-tools";

const pressCycleShortcut = async (): Promise<void> => {
  await userEvent.keyboard("{Alt>}{Shift>}T{/Shift}{/Alt}");
};

describe("DevThemeTools", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    vi.stubEnv("NODE_ENV", "development");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("moves to the next Theme when the cycle shortcut is pressed", async () => {
    render(<DevThemeTools />);

    await pressCycleShortcut();

    expect(document.documentElement).toHaveAttribute("data-theme", "paper-ink");
  });

  it("wraps from the last Theme back to the first when the cycle shortcut is pressed", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, THEMES[THEMES.length - 1].id);
    render(<DevThemeTools />);

    await pressCycleShortcut();

    expect(document.documentElement).toHaveAttribute("data-theme", "classic");
  });

  it("keeps the current Theme when the cycle shortcut is pressed while typing in an input", async () => {
    render(
      <>
        <input aria-label="Title" />
        <DevThemeTools />
      </>,
    );
    await userEvent.click(screen.getByRole("textbox", { name: "Title" }));

    await pressCycleShortcut();

    expect(document.documentElement).not.toHaveAttribute("data-theme");
  });

  it("switches to the Theme chosen in the panel", async () => {
    render(<DevThemeTools />);

    await userEvent.click(screen.getByRole("radio", { name: "Paper & ink" }));

    expect(document.documentElement).toHaveAttribute("data-theme", "paper-ink");
  });

  it("checks the Theme in the Settings picker after the shortcut moves to it", async () => {
    render(
      <>
        <ThemeSetting />
        <DevThemeTools />
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Theme" }));

    await pressCycleShortcut();

    const picker = screen.getByRole("radiogroup", { name: "Theme" });
    expect(within(picker).getByRole("radio", { name: "Paper & ink" })).toBeChecked();
  });

  it("shows no panel outside development", () => {
    vi.stubEnv("NODE_ENV", "production");
    render(<DevThemeTools />);

    expect(screen.queryByRole("radio", { name: "Paper & ink" })).not.toBeInTheDocument();
  });

  it("ignores the cycle shortcut outside development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    render(<DevThemeTools />);

    await pressCycleShortcut();

    expect(document.documentElement).not.toHaveAttribute("data-theme");
  });
});
