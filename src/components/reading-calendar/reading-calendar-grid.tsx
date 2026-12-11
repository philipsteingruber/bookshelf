"use client";

import React from "react";

import type { ReadingCalendarLevel } from "@/lib/reading";
import { buildReadingCalendarWeeks } from "@/lib/reading";
import { cn } from "@/lib/utils";

/** What the grid needs to know about a day with reading on it. */
export interface ReadingCalendarGridDay {
  /** YYYY-MM-DD in the reader's timezone. */
  date: string;
  pages: number;
  level: ReadingCalendarLevel;
}

export interface ReadingCalendarCellContext<T extends ReadingCalendarGridDay> {
  /** YYYY-MM-DD of the cell. */
  date: string;
  /** The day's reading, or null when nothing was read on it. */
  day: T | null;
  isFuture: boolean;
  /** The shaded square the grid would render on its own. */
  cell: React.ReactElement;
}

export interface ReadingCalendarGridProps<T extends ReadingCalendarGridDay> {
  year: number;
  /** The year's reading days with their shade level; days not listed had no reading. */
  days: T[];
  /**
   * Today's date key in the reader's timezone, for the current year. Days after it are shown as not yet
   * come, and in "scroll" mode the grid opens scrolled to its week. Leave it out for a past year.
   */
  today?: string;
  /**
   * How the grid fits its container.
   * - "scroll" (default): fixed, readable cells; on narrow screens the weeks scroll sideways.
   * - "width": cells shrink or grow so all weeks fit the container's width, with no scroll container, so
   *   nothing captures taps or swipes (for the Year in Review Story).
   */
  fit?: "scroll" | "width";
  /**
   * Makes the grid interactive. Called once per day of the year; return `cell`, wrapped (for example in a
   * tooltip trigger) or replaced. The grid owns each day's slot: it places the returned node in the day's
   * position and keeps the scroll-to-today marker on that slot, so the returned node needs no layout or
   * data attributes of its own, and should fill the slot (`cell` does). With `renderCell` the day slots are
   * exposed to assistive technology, so give the returned node an accessible label; the month and weekday
   * labels stay hidden either way. Without it the grid is static: nothing focusable, and screen readers get
   * only the text summary.
   */
  renderCell?: (context: ReadingCalendarCellContext<T>) => React.ReactNode;
  className?: string;
}

const CELL_SIZE_PX = 12;
const CELL_GAP_PX = 3;
const STEP_PX = CELL_SIZE_PX + CELL_GAP_PX;
/** Month labels span this many weeks; months start at least four weeks apart, so labels never overlap. */
const MONTH_LABEL_WEEKS = 4;
const WEEKDAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];

/** Colours come from theme tokens only (ADR 0005): empty days use the muted surface, reading shades the primary. */
const LEVEL_CLASSES: Record<ReadingCalendarLevel, string> = {
  0: "bg-muted",
  1: "bg-primary/25",
  2: "bg-primary/50",
  3: "bg-primary/75",
  4: "bg-primary",
};
/** Days not yet come: an outline with no fill, so they never read as days without reading. */
const FUTURE_CLASS = "border border-dashed border-muted-foreground/30 bg-transparent";

const Swatch = ({ className }: { className: string }): React.ReactElement => (
  <span
    className={cn("inline-block shrink-0 rounded-[3px]", className)}
    style={{ width: CELL_SIZE_PX, height: CELL_SIZE_PX }}
  />
);

const describeYear = (year: number, days: ReadingCalendarGridDay[], today: string | undefined): string => {
  const pages = days.reduce((sum, day) => sum + day.pages, 0);
  const dayWord = days.length === 1 ? "day" : "days";
  const soFar = today ? " so far" : "";
  return days.length === 0
    ? `Reading Calendar for ${year}: no reading days${soFar}.`
    : `Reading Calendar for ${year}: read on ${days.length} ${dayWord}${soFar}, ${pages.toLocaleString()} pages in total.`;
};

/** The weekday labels as a column of their own, beside the scrolling weeks (rows are fixed, so they line up). */
const WeekdayColumn = (): React.ReactElement => (
  <div
    aria-hidden
    className="text-muted-foreground grid shrink-0 text-[10px] leading-none"
    style={{ gridTemplateRows: `auto repeat(7, ${CELL_SIZE_PX}px)`, rowGap: CELL_GAP_PX }}
  >
    {/* Keeps the month row's height so the weekdays line up with the cells */}
    <span className="invisible pb-0.5">Jan</span>
    {WEEKDAY_LABELS.map((label, index) => (
      <span key={index} className="flex items-center">
        {label}
      </span>
    ))}
  </div>
);

/**
 * One year of days as Monday-first weeks, each shaded by its Pages Read relative to the year's other
 * reading days. Presentational: the caller supplies the days and, optionally, interactivity.
 */
export const ReadingCalendarGrid = <T extends ReadingCalendarGridDay>({
  year,
  days,
  today,
  fit = "scroll",
  renderCell,
  className,
}: ReadingCalendarGridProps<T>): React.ReactElement => {
  const { weeks, months } = buildReadingCalendarWeeks(year);
  const daysByDate = new Map(days.map((day) => [day.date, day]));
  const fitsWidth = fit === "width";
  // In "width" mode the weekday labels share the grid as its first column, so their rows follow the cells
  const firstWeekColumn = fitsWidth ? 2 : 1;

  // Opens the grid at the current week. A ref callback runs once the cells are in the DOM, so no effect is
  // needed; useCallback keeps it stable so a re-render doesn't scroll the reader back.
  const scrollToToday = React.useCallback(
    (container: HTMLDivElement | null): void => {
      if (!container || !today) return;
      const todaySlot = container.querySelector<HTMLElement>("[data-today]");
      if (!todaySlot) return;
      container.scrollLeft = todaySlot.offsetLeft + todaySlot.offsetWidth - container.clientWidth + STEP_PX * 2;
    },
    [today],
  );

  const grid = (
    <div
      className="relative grid"
      style={{
        gridTemplateColumns: `${fitsWidth ? "auto " : ""}repeat(${weeks.length}, ${fitsWidth ? "minmax(0, 1fr)" : `${CELL_SIZE_PX}px`})`,
        gridTemplateRows: `auto repeat(7, ${fitsWidth ? "auto" : `${CELL_SIZE_PX}px`})`,
        gap: fitsWidth ? 2 : CELL_GAP_PX,
        width: fitsWidth ? "100%" : weeks.length * STEP_PX - CELL_GAP_PX,
      }}
    >
      {months.map(({ label, weekIndex }) => (
        <span
          key={label}
          aria-hidden
          className="text-muted-foreground pb-0.5 text-[10px] leading-none whitespace-nowrap"
          style={{
            gridRow: 1,
            gridColumn: `${firstWeekColumn + weekIndex} / span ${Math.min(MONTH_LABEL_WEEKS, weeks.length - weekIndex)}`,
          }}
        >
          {label}
        </span>
      ))}
      {fitsWidth &&
        WEEKDAY_LABELS.map((label, dayIndex) => (
          <span
            key={`weekday-${dayIndex}`}
            aria-hidden
            className="text-muted-foreground flex items-center pr-1 text-[10px] leading-none"
            style={{ gridRow: dayIndex + 2, gridColumn: 1 }}
          >
            {label}
          </span>
        ))}
      {weeks.flatMap((week, weekIndex) =>
        week.map((date, dayIndex) => {
          if (date === null) return null;

          const day = daysByDate.get(date) ?? null;
          const isFuture = today !== undefined && date > today;
          const cell = (
            <span
              className={cn(
                "block aspect-square w-full rounded-[3px]",
                isFuture ? FUTURE_CLASS : LEVEL_CLASSES[day?.level ?? 0],
              )}
            />
          );
          return (
            <div
              key={date}
              data-date={date}
              data-today={date === today ? "" : undefined}
              aria-hidden={renderCell ? undefined : true}
              className="flex"
              style={{ gridRow: dayIndex + 2, gridColumn: firstWeekColumn + weekIndex }}
            >
              {renderCell ? renderCell({ date, day, isFuture, cell }) : cell}
            </div>
          );
        }),
      )}
    </div>
  );

  return (
    <figure className={cn("flex w-full flex-col gap-3", className)}>
      <figcaption className="sr-only">{describeYear(year, days, today)}</figcaption>
      {fitsWidth ? (
        grid
      ) : (
        <div className="flex gap-2">
          <WeekdayColumn />
          <div ref={scrollToToday} className="min-w-0 overflow-x-auto pb-2">
            {grid}
          </div>
        </div>
      )}
      <div
        className="text-muted-foreground flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-xs"
        aria-hidden
      >
        {today && (
          <span className="flex items-center gap-1.5">
            <Swatch className={FUTURE_CLASS} />
            Not yet
          </span>
        )}
        <span className="flex items-center gap-1">
          Less
          {([0, 1, 2, 3, 4] as const).map((level) => (
            <Swatch key={level} className={LEVEL_CLASSES[level]} />
          ))}
          More
        </span>
      </div>
    </figure>
  );
};
