"use client";

import { useLayoutEffect } from "react";

import { applyStoredTheme } from "@/hooks/ui";

// The pre-paint script in the root layout sets the Theme attribute on `html`. In development,
// Strict Mode's remount resets `html` to the attributes React renders from JSX, clearing it, and
// nothing in render can restore it because the server cannot know the stored Theme. This is a
// DOM sync with an external store (localStorage) that must happen after mount, so an effect is
// the right tool; useLayoutEffect runs before paint, so there is no visible flash. In production
// it re-applies the value the script already set, a no-op.
const ThemeAttributeSync = (): null => {
  useLayoutEffect(() => {
    applyStoredTheme();
  }, []);

  return null;
};

export default ThemeAttributeSync;
