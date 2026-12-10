"use client";

import { useEffect } from "react";

import { Card } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useThemeChoice } from "@/hooks/ui";
import { resolveTheme, THEMES } from "@/lib/theme/themes";

// Development-only tooling for comparing Themes on real pages (#80): a floating panel and an
// Alt+Shift+T shortcut that cycles to the next Theme. Both sit on useThemeChoice, the same store as
// the Settings picker, so the three always agree. Delete this file and its one line in the root
// layout once the comparison is done; nothing else depends on it.

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement ||
  target instanceof HTMLTextAreaElement ||
  target instanceof HTMLSelectElement ||
  (target instanceof HTMLElement && target.isContentEditable);

const isCycleShortcut = (event: KeyboardEvent): boolean =>
  // `code` rather than `key`: Alt changes the produced character on some layouts and on macOS.
  event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === "KeyT";

const ThemeComparisonTools = (): React.ReactElement => {
  const { theme, chooseTheme } = useThemeChoice();

  // A global shortcut has to listen on window, an external system React has no prop for, so
  // subscribing and unsubscribing is exactly what an effect is for.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!isCycleShortcut(event) || isTypingTarget(event.target)) return;
      event.preventDefault();
      const index = THEMES.findIndex((entry) => entry.id === theme);
      chooseTheme(THEMES[(index + 1) % THEMES.length].id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [theme, chooseTheme]);

  return (
    <Card className="fixed right-4 bottom-4 z-50 gap-2 p-2 shadow-lg">
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        aria-label="Theme (dev)"
        value={theme}
        onValueChange={(value) => {
          // Clicking the active item deselects it and reports ""; keep the current Theme then.
          if (value) chooseTheme(resolveTheme(value));
        }}
      >
        {THEMES.map((entry) => (
          <ToggleGroupItem key={entry.id} value={entry.id}>
            {entry.name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Card>
  );
};

// Next.js inlines process.env.NODE_ENV at build time, so in a production build this condition is
// the constant false: the minifier drops the branch, and with it ThemeComparisonTools and its
// imports, leaving a component that renders nothing.
const DevThemeTools = (): React.ReactElement | null =>
  process.env.NODE_ENV === "development" ? <ThemeComparisonTools /> : null;

export default DevThemeTools;
