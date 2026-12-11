"use client";

import { PaletteIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useThemeChoice } from "@/hooks/ui";
import { resolveTheme, THEMES } from "@/lib/theme/themes";

const ThemeSetting = (): React.ReactElement => {
  const { theme: activeTheme, chooseTheme } = useThemeChoice();

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="cursor-pointer" aria-label="Theme">
          <PaletteIcon />
          <span className="hidden 2xl:inline">Theme</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Theme</DialogTitle>
          <DialogDescription>
            The look of Bookshelf on this device. Every Theme works in light and dark Appearance.
          </DialogDescription>
        </DialogHeader>
        <RadioGroup aria-label="Theme" value={activeTheme} onValueChange={(value) => chooseTheme(resolveTheme(value))}>
          {THEMES.map((theme) => (
            <div key={theme.id} className="flex items-center gap-3">
              <RadioGroupItem id={`theme-${theme.id}`} value={theme.id} />
              <Label htmlFor={`theme-${theme.id}`}>{theme.name}</Label>
            </div>
          ))}
        </RadioGroup>
      </DialogContent>
    </Dialog>
  );
};

export default ThemeSetting;
