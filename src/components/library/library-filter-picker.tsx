"use client";

import { type ChangeEvent } from "react";

import {
  ArrowUpDown,
  BookCheckIcon,
  BookmarkIcon,
  BookOpenIcon,
  CalendarIcon,
  ClockIcon,
  FilterIcon,
  LibraryIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger } from "@/components/ui/select";
import type { ReadStatus } from "@/generated/prisma/enums";
import { formatSteamLevel, STEAM_LEVELS, type SteamLevel } from "@/lib/book/steam-level";
import { DEFAULT_FILTER, DEFAULT_SORTING, sortGroups } from "@/lib/constants";
import type { SortItem, SortOptions, StatusFilterOption } from "@/lib/types";
import { cn } from "@/lib/utils";
import { trpc } from "@/trpc/client";

/** The year filter's "no year" choice: Select values can't be null. */
const ANY_YEAR = "ANY";

const steamLevelOptions = STEAM_LEVELS.map((level) => ({ value: String(level), label: formatSteamLevel(level) }));

const statusFilterOptions: StatusFilterOption[] = [
  {
    Icon: LibraryIcon,
    text: "All books",
    value: "ALL_BOOKS",
  },
  {
    Icon: BookmarkIcon,
    text: "To read",
    value: "TO_READ",
  },
  {
    Icon: ClockIcon,
    text: "Read next",
    value: "READ_NEXT",
  },
  {
    Icon: BookOpenIcon,
    text: "Reading",
    value: "READING",
  },
  {
    Icon: BookCheckIcon,
    text: "Read",
    value: "READ",
  },
  {
    Icon: XIcon,
    text: "DNF",
    value: "DNF",
  },
];

const LibraryFilterPicker = ({
  selectedSorting,
  onSortingChange,
  inputSearch,
  onSearchChange,
  selectedFilter,
  onFilterChange,
  onClearFilters,
  unrated,
  onUnratedChange,
  genres,
  onGenresChange,
  steamLevels,
  onSteamLevelsChange,
  finishedYear,
  onFinishedYearChange,
  className,
}: {
  selectedSorting: SortOptions;
  onSortingChange: (value: SortOptions) => void;
  inputSearch: string;
  onSearchChange: (event: ChangeEvent<HTMLInputElement>) => void;
  selectedFilter: ReadStatus | "ALL_BOOKS";
  onFilterChange: (value: ReadStatus | "ALL_BOOKS") => void;
  onClearFilters: () => void;
  unrated: boolean;
  onUnratedChange: (val: boolean) => void;
  genres: string[];
  onGenresChange: (genres: string[]) => void;
  steamLevels: SteamLevel[];
  onSteamLevelsChange: (levels: SteamLevel[]) => void;
  finishedYear: number | null;
  onFinishedYearChange: (year: number | null) => void;
  className?: string;
}): React.ReactElement => {
  const { data: filterOptions } = trpc.book.getLibraryFilterOptions.useQuery();

  // Derived values
  const hasActiveFilters =
    inputSearch !== "" ||
    selectedFilter !== DEFAULT_FILTER ||
    selectedSorting !== DEFAULT_SORTING ||
    unrated ||
    genres.length > 0 ||
    steamLevels.length > 0 ||
    finishedYear !== null;
  const genreOptions = (filterOptions?.genres ?? []).map((name) => ({ value: name, label: name }));

  // Callbacks
  const getSelectedSort = (): SortItem | undefined => {
    return sortGroups.flatMap((group) => group.items).find((item) => item.value === selectedSorting);
  };
  const getSelectedFilter = (): StatusFilterOption | undefined => {
    return statusFilterOptions.find((item) => item.value === selectedFilter);
  };

  return (
    <Card className={cn("flex flex-col items-center justify-center rounded-md px-4 py-4 md:px-6", className)}>
      <div className="flex w-full flex-col items-center gap-y-4 sm:gap-y-2 md:flex-row md:justify-between">
        <span className="flex items-center gap-x-2 text-sm">
          <FilterIcon className="size-6" />
          Filters & sorting
        </span>

        <Select value={selectedSorting} onValueChange={onSortingChange}>
          <SelectTrigger className="w-[175px]">
            <span className="flex items-center gap-x-2">
              <ArrowUpDown /> {getSelectedSort()?.text}
            </span>
          </SelectTrigger>
          <SelectContent position="popper">
            {sortGroups.map((sortGroup) => (
              <SelectGroup key={sortGroup.text}>
                {sortGroup.items.map((item) => (
                  <SelectItem value={item.value} key={item.text} className="flex items-center justify-between gap-x-2">
                    <span className="flex items-center gap-x-1">
                      <item.Icon />
                      {item.text}
                    </span>
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex w-full">
        <div className="bg-background flex w-full items-center gap-x-1 rounded-md border px-4 py-2">
          <SearchIcon />
          <Input
            value={inputSearch}
            onChange={onSearchChange}
            className="dark:bg-background border-0 focus-visible:ring-0"
            placeholder="Search by title, author, series, ISBN or genre"
            autoFocus
          />
        </div>
      </div>
      <div className="flex flex-col items-center gap-y-4 md:flex-row md:gap-x-4 md:gap-y-0">
        <Select value={selectedFilter ?? undefined} onValueChange={onFilterChange}>
          <SelectTrigger>
            <FilterIcon /> {getSelectedFilter()?.text}
          </SelectTrigger>
          <SelectContent position="popper">
            {statusFilterOptions.map((item) => (
              <SelectItem className="flex items-center gap-x-1" key={item.text} value={item.value}>
                <item.Icon />
                {item.text}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={finishedYear === null ? ANY_YEAR : String(finishedYear)}
          onValueChange={(value) => onFinishedYearChange(value === ANY_YEAR ? null : Number(value))}
        >
          <SelectTrigger aria-label="Year finished">
            <CalendarIcon /> {finishedYear === null ? "Finished any year" : `Finished in ${finishedYear}`}
          </SelectTrigger>
          <SelectContent position="popper">
            <SelectItem value={ANY_YEAR}>Any year</SelectItem>
            {(filterOptions?.finishedYears ?? []).map((year) => (
              <SelectItem key={year} value={String(year)}>
                {year}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-x-2">
          <Checkbox id="unrated" checked={unrated} onCheckedChange={onUnratedChange} />
          <Label htmlFor="unrated" className="cursor-pointer">
            Unrated only
          </Label>
        </div>
        <Button onClick={onClearFilters} disabled={!hasActiveFilters}>
          Reset filters
        </Button>
      </div>
      <div className="mt-4 flex w-full flex-col gap-4 md:flex-row">
        <MultiSelect
          options={genreOptions}
          value={genres}
          onChange={onGenresChange}
          placeholder="Any Genre"
          searchPlaceholder="Search Genres, e.g. Fantasy"
          emptyMessage="No matching Genre."
        />
        <MultiSelect
          options={steamLevelOptions}
          value={steamLevels.map(String)}
          onChange={(values) => onSteamLevelsChange(STEAM_LEVELS.filter((level) => values.includes(String(level))))}
          placeholder="Any Steam Level"
          searchPlaceholder="Search Steam Levels, e.g. Open door"
          emptyMessage="No matching Steam Level."
        />
      </div>
    </Card>
  );
};

export default LibraryFilterPicker;
