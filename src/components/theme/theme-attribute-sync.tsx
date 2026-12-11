"use client";

import { useLayoutEffect } from "react";

import { applyStoredTheme } from "@/hooks/ui";

// Belt and braces, as next-themes does for its own class: the pre-paint script in the root layout
// is what applies the Theme, and this re-applies it once after hydration in case anything
// rebuilt or reset the `html` attributes since (the server can't render the stored Theme, so
// render can't guarantee it). Syncing the DOM with an external store (localStorage) after mount
// is what an effect is for; useLayoutEffect runs before paint, so a re-apply never flashes.
// Normally it re-sets the value the script already set, a no-op.
const ThemeAttributeSync = (): null => {
  useLayoutEffect(() => {
    applyStoredTheme();
  }, []);

  return null;
};

export default ThemeAttributeSync;
