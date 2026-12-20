"use client";

import { useState } from "react";

import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import type { DateRange } from "react-day-picker";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  customRangeSchema,
  formatDateKey,
  parseDateKey,
  PERIOD_PRESETS,
  type PeriodPreset,
  type PeriodSelection,
} from "@/lib/period-stats/period";

const PRESET_LABELS: Record<PeriodPreset, string> = {
  "this-year": "This year",
  "last-12-months": "Last 12 months",
  "all-time": "All time",
};

/** The Select value that opens the custom range picker. */
const CUSTOM = "custom";

/** A day key as the reader sees it, e.g. "3 Feb 2025". */
export const formatDay = (key: string): string => format(parseDateKey(key), "d MMM yyyy");

/** The year presets: each past year with reading, plus a bookmarked year that no longer has any. */
const yearOptionsOf = (years: number[], period: PeriodSelection): number[] =>
  typeof period === "number" && !years.includes(period) ? [...years, period].sort((a, b) => b - a) : years;

const selectValueOf = (period: PeriodSelection): string => (typeof period === "object" ? CUSTOM : String(period));

/**
 * The Period picker: the presets, each past year with reading, and a custom range chosen on a calendar.
 * A custom range applies only once it has a first and a last day, in that order.
 */
const PeriodPicker = ({
  period,
  years,
  onChange,
}: {
  period: PeriodSelection;
  years: number[];
  onChange: (period: PeriodSelection) => void;
}): React.ReactElement => {
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>();

  const draftRange =
    draft?.from && draft.to
      ? customRangeSchema.safeParse({ from: formatDateKey(draft.from), to: formatDateKey(draft.to) })
      : null;
  const yearOptions = yearOptionsOf(years, period);

  const openCustom = (): void => {
    setDraft(typeof period === "object" ? { from: parseDateKey(period.from), to: parseDateKey(period.to) } : undefined);
    setIsCustomOpen(true);
  };

  const handleSelect = (value: string): void => {
    if (value === CUSTOM) {
      openCustom();
      return;
    }
    onChange(PERIOD_PRESETS.find((preset) => preset === value) ?? Number(value));
  };

  const handleApply = (): void => {
    if (!draftRange?.success) return;
    onChange(draftRange.data);
    setIsCustomOpen(false);
  };

  return (
    <Popover open={isCustomOpen} onOpenChange={setIsCustomOpen}>
      <div className="flex flex-wrap items-center gap-2">
        <PopoverAnchor asChild>
          <div>
            <Select value={selectValueOf(period)} onValueChange={handleSelect}>
              <SelectTrigger aria-label="Period" className="min-w-44">
                <CalendarIcon />
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                {PERIOD_PRESETS.map((preset) => (
                  <SelectItem key={preset} value={preset}>
                    {PRESET_LABELS[preset]}
                  </SelectItem>
                ))}
                {yearOptions.length > 0 && <SelectSeparator />}
                {yearOptions.map((year) => (
                  <SelectItem key={year} value={String(year)}>
                    {year}
                  </SelectItem>
                ))}
                <SelectSeparator />
                <SelectItem value={CUSTOM}>Custom range</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </PopoverAnchor>
        {typeof period === "object" && (
          <Button variant="outline" onClick={openCustom}>
            {formatDay(period.from)} – {formatDay(period.to)}
          </Button>
        )}
      </div>
      {/* Choosing "Custom range" closes the Select, which hands focus back to its trigger just after the calendar
          opens; dismissing on focus-out would close the calendar at once. A click outside or Escape still closes it. */}
      <PopoverContent className="w-auto p-0" align="start" onFocusOutside={(event) => event.preventDefault()}>
        <Calendar
          mode="range"
          selected={draft}
          onSelect={setDraft}
          defaultMonth={draft?.from}
          disabled={{ after: new Date() }}
          captionLayout="dropdown"
        />
        <div className="flex items-center justify-between gap-2 border-t p-3">
          <span className="text-muted-foreground text-sm">
            {draft?.from ? formatDay(formatDateKey(draft.from)) : "First day"} –{" "}
            {draft?.to ? formatDay(formatDateKey(draft.to)) : "last day"}
          </span>
          <Button size="sm" onClick={handleApply} disabled={!draftRange?.success}>
            Apply
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
};

export default PeriodPicker;
