"use client";

import { useSyncExternalStore } from "react";

export const SHOW_PRIVATE_BOOKS_STORAGE_KEY = "dashboard-show-private-books";

// The browser's `storage` event only reaches other tabs, so this tab's own writes notify these directly.
const listeners = new Set<() => void>();

const subscribe = (onChange: () => void): (() => void) => {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
};

const getSnapshot = (): boolean => localStorage.getItem(SHOW_PRIVATE_BOOKS_STORAGE_KEY) === "true";

// Hidden on the server and during hydration, so no Private Book is rendered before the stored choice is read.
const getServerSnapshot = (): boolean => false;

const setShowPrivateBooks = (show: boolean): void => {
  try {
    localStorage.setItem(SHOW_PRIVATE_BOOKS_STORAGE_KEY, String(show));
  } catch (error) {
    // Storage can be full or blocked; the toggle then just isn't remembered.
    console.warn("Could not save the show private books setting", error);
  }
  listeners.forEach((listener) => listener());
};

/**
 * The dashboard's "show private books" toggle, remembered in this browser's localStorage.
 * Defaults to hidden when nothing is stored.
 */
export const useShowPrivateBooks = (): {
  showPrivateBooks: boolean;
  setShowPrivateBooks: (show: boolean) => void;
} => {
  const showPrivateBooks = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return { showPrivateBooks, setShowPrivateBooks };
};
