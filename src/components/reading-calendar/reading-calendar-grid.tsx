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
  /** The rendered square; wrap it (for example in a tooltip trigger) and return it. */
  cell: React.ReactElement;
}

export interface ReadingCalendarGridProps<T extends ReadingCalendarGridDay> {
  year: number;
  /** The year's reading days with their shade level; days not listed had no reading. */
  days: T[];
  /**
   * Today's date key in the reader's timezone, for the current year. Days after it are shown as not yet
   * come, and the grid opens scrolled to its week. Leave it out for a past year.
   */
  today?: string;
  /**
   * Makes cells interactive by wrapping each one, for example in a tooltip. Without it the grid is static:
   * no focusable elements, so it can sit inside a tappable Story slide.
   */
  renderCell?: (context: ReadingCalendarCellContext<T>) => React.ReactNode;
  className?: string;
}

const CELL_SIZE_PX = 12;
const CELL_GAP_PX = 3;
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

/**
 * One year of days as Monday-first weeks, each shaded by its Pages Read relative to the year's other
 * reading days. Presentational: the caller supplies the days and, optionally, interactivity.
 */
export const ReadingCalendarGrid = <T extends ReadingCalendarGridDay>({
  year,
  days,
  today,
  renderCell,
  className,
}: ReadingCalendarGridProps<T>): React.ReactElement => {
  const { weeks, months } = buildReadingCalendarWeeks(year);
  const daysByDate = new Map(days.map((day) => [day.date, day]));
  const step = CELL_SIZE_PX + CELL_GAP_PX;

  // Opens the grid at the current week. A ref callback runs once the cells are in the DOM, so no effect is
  // needed; useCallback keeps it stable so a re-render doesn't scroll the reader back.
  const scrollToToday = React.useCallback(
    (container: HTMLDivElement | null): void => {
      if (!container || !today) return;
      const todayCell = container.querySelector<HTMLElement>("[data-today]");
      if (!todayCell) return;
      const trailingSpace = (CELL_SIZE_PX + CELL_GAP_PX) * 2;
      container.scrollLeft = todayCell.offsetLeft + todayCell.offsetWidth - container.clientWidth + trailingSpace;
    },
    [today],
  );

  return (
    <figure className={cn("flex w-full flex-col gap-3", className)}>
      <figcaption className="sr-only">{describeYear(year, days, today)}</figcaption>
      <div className="flex gap-2" aria-hidden={renderCell ? undefined : true}>
        <div
          className="text-muted-foreground grid shrink-0 text-[10px] leading-none"
          style={{ gridTemplateRows: `${CELL_SIZE_PX + 4}px repeat(7, ${CELL_SIZE_PX}px)`, rowGap: CELL_GAP_PX }}
        >
          <span />
          {WEEKDAY_LABELS.map((label, index) => (
            <span key={index} className="flex items-center">
              {label}
            </span>
          ))}
        </div>
        <div ref={scrollToToday} className="min-w-0 overflow-x-auto pb-2">
          <div className="relative" style={{ width: weeks.length * step - CELL_GAP_PX }}>
            <div
              className="text-muted-foreground relative text-[10px] leading-none"
              style={{ height: CELL_SIZE_PX + 4 }}
            >
              {months.map(({ label, weekIndex }) => (
                <span key={label} className="absolute top-0" style={{ left: weekIndex * step }}>
                  {label}
                </span>
              ))}
            </div>
            <div
              className="grid grid-flow-col"
              style={{
                gridTemplateRows: `repeat(7, ${CELL_SIZE_PX}px)`,
                gridAutoColumns: `${CELL_SIZE_PX}px`,
                gap: CELL_GAP_PX,
                marginTop: CELL_GAP_PX,
              }}
            >
              {weeks.flatMap((week, weekIndex) =>
                week.map((date, dayIndex) => {
                  const key = `${weekIndex}-${dayIndex}`;
                  if (date === null) return <span key={key} />;

                  const day = daysByDate.get(date) ?? null;
                  const isFuture = today !== undefined && date > today;
                  const cell = (
                    <span
                      data-date={date}
                      data-today={date === today ? "" : undefined}
                      className={cn(
                        "block size-full rounded-[3px]",
                        isFuture ? FUTURE_CLASS : LEVEL_CLASSES[day?.level ?? 0],
                      )}
                    />
                  );
                  return (
                    <React.Fragment key={key}>
                      {renderCell ? renderCell({ date, day, isFuture, cell }) : cell}
                    </React.Fragment>
                  );
                }),
              )}
            </div>
          </div>
        </div>
      </div>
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
