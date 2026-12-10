"use client";

import { useSyncExternalStore } from "react";

import { DEFAULT_THEME, resolveTheme, THEME_ATTRIBUTE, THEME_STORAGE_KEY, type ThemeId } from "@/lib/theme/themes";

// The Theme lives outside React: localStorage holds this device's choice and the root `html`
// attribute selects the token set. Every caller of useThemeChoice (the Settings picker, and the
// dev comparison tooling) reads and writes this one store, so they can never disagree.
const listeners = new Set<() => void>();

const readStoredTheme = (): string | null => {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    // Storage can be unavailable (privacy modes, blocked cookies); the default Theme still works.
    return null;
  }
};

const getSnapshot = (): ThemeId => resolveTheme(readStoredTheme());

const getServerSnapshot = (): ThemeId => DEFAULT_THEME;

const subscribe = (onChange: () => void): (() => void) => {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
};

const chooseTheme = (theme: ThemeId): void => {
  document.documentElement.setAttribute(THEME_ATTRIBUTE, theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Not persisted, but still applied for this page view.
  }
  listeners.forEach((listener) => listener());
};

/** Sets the root attribute from this device's stored Theme, without changing what is stored. */
export const applyStoredTheme = (): void => {
  document.documentElement.setAttribute(THEME_ATTRIBUTE, getSnapshot());
};

export const useThemeChoice = (): { theme: ThemeId; chooseTheme: (theme: ThemeId) => void } => {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return { theme, chooseTheme };
};
