"use client";

import Link from "next/link";

import { BookIcon, FlameIcon, PlusIcon } from "lucide-react";

import ExportDataDialog from "@/components/settings/export-data-dialog";
import ImportDataDialog from "@/components/settings/import-data-dialog";
import PrivateGenresSetting from "@/components/settings/private-genres-setting";
import StreakThresholdSetting from "@/components/settings/streak-threshold-setting";
import ThemeSetting from "@/components/settings/theme-setting";
import { useReadingStats } from "@/hooks/reading";
import { cn } from "@/lib/utils";

import { Button } from "../ui/button";
import { Separator } from "../ui/separator";
import { SidebarTrigger } from "../ui/sidebar";

/** The header shown at the top of every signed-in page. */
const AppHeader = (): React.ReactElement => {
  return (
    <>
      {/* Wraps instead of squeezing: when the settings row no longer fits beside the logo it drops onto its own line,
          and the settings buttons collapse to icons below 2xl. */}
      <header className="relative flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 overflow-hidden p-2 py-4">
        {process.env.NODE_ENV === "development" && (
          <div className="bg-warning text-warning-foreground absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded px-3 py-0.5 text-xl font-medium">
            Development
          </div>
        )}
        <div className="flex shrink-0 items-center gap-8">
          {/* Phones only: on desktop the sidebar's own top icon toggles it. */}
          <SidebarTrigger className="[&>svg]:text-muted-foreground md:hidden [&>svg]:size-6!" />
          <div className="flex flex-col gap-y-2">
            <Link href="/" className="flex items-center gap-x-2 font-serif text-2xl lg:gap-x-4 lg:text-4xl">
              <BookIcon className="size-8" /> Bookshelf
            </Link>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2 pr-4 lg:gap-x-8">
          <StreakThresholdSetting>
            <StreakIndicator className="hidden md:flex" />
          </StreakThresholdSetting>
          <div className="flex flex-wrap items-center justify-end gap-2 lg:gap-x-4">
            <ThemeSetting />
            <PrivateGenresSetting />
            <ImportDataDialog />
            <ExportDataDialog />
            <Link href={"/books/create"}>
              <Button className="cursor-pointer">
                <PlusIcon /> Add
              </Button>
            </Link>
          </div>
        </div>
      </header>
      <Separator />
    </>
  );
};

const StreakIndicator = ({ className }: { className?: string }): React.ReactElement => {
  const { isStreakActive, currentStreak, isPending } = useReadingStats();

  const hasStreak = currentStreak > 0;

  const getMessage = (): string => {
    if (isStreakActive) {
      return `You're on a ${currentStreak} day streak, keep it going!`;
    }
    if (hasStreak) {
      return `You have a ${currentStreak} day streak, read today to keep it!`;
    }
    return "You lost your streak, get back on the horse!";
  };
  const getShortMessage = (): string => {
    if (isStreakActive || hasStreak) {
      return `On a ${currentStreak} day streak`;
    }
    return "You lost your streak, get back on the horse!";
  };

  return (
    <div
      className={cn(
        hasStreak ? "rounded-md border-2 font-semibold shadow-md" : null,
        "flex cursor-default items-center gap-x-2 px-4 py-2 whitespace-nowrap",
        className,
      )}
    >
      {isPending ? null : (
        <>
          <FlameIcon className={cn("shrink-0", hasStreak ? "text-warning" : "text-muted-foreground")} />
          <span className="text-primary hidden 2xl:flex">{getMessage()}</span>
          <span className="text-primary flex 2xl:hidden">{getShortMessage()}</span>
        </>
      )}
    </div>
  );
};

export default AppHeader;
