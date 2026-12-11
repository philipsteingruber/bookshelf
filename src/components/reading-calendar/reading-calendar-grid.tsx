"use client";

import React from "react";

import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import type { ReadingCalendarDayBook, ReadingCalendarLevel, ReadingCalendarShadedDay } from "@/lib/reading";
import { buildReadingCalendarWeeks, describeReadingCalendarDay, moveReadingCalendarFocus } from "@/lib/reading";
import { cn } from "@/lib/utils";

/** A day the grid draws: its shade, and the books read on it when the grid shows each day's detail. */
export type ReadingCalendarGridDay = ReadingCalendarShadedDay & { books?: ReadingCalendarDayBook[] };

export interface ReadingCalendarGridProps {
  year: number;
  /** The year's reading days with their shade level; days not listed had no reading. */
  days: ReadingCalendarGridDay[];
  /**
   * Today's date key in the reader's timezone, for the current year. Days after it are shown as not yet
   * come, and in "scroll" mode the grid opens scrolled to its week. Leave it out for a past year.
   */
  today?: string;
  /**
   * How the grid fits its container.
   * - "scroll" (default): fixed, readable cells; on narrow screens the weeks scroll sideways, with the
   *   weekday labels pinned at the left.
   * - "width": the year is split into two stacked halves (January to June, July to December) whose cells
   *   grow or shrink to fill the container's width, with no scroll container, so nothing captures taps or
   *   swipes (for the Year in Review Story).
   */
  fit?: "scroll" | "width";
  /**
   * Lets the reader explore each day: past days become one keyboard stop (arrow keys move between them,
   * Home and End jump to the year's ends), and hovering, tapping, Enter or Space shows the day's date,
   * Pages Read and `books`. Without it the grid is static: nothing focusable, and screen readers get only
   * the text summary.
   */
  interactive?: boolean;
  className?: string;
}

const CELL_SIZE_PX = 12;
const CELL_GAP_PX = 3;
const STEP_PX = CELL_SIZE_PX + CELL_GAP_PX;
/** Wide enough for "Mon" at the label size, with a little space before the cells. */
const WEEKDAY_COLUMN_PX = 28;
/** Month labels span this many weeks; months start at least four weeks apart, so labels never overlap. */
const MONTH_LABEL_WEEKS = 4;
const WEEKDAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", ""];
/** "width" mode starts its second half at the week holding 1 July. */
const SECOND_HALF_MONTH = "Jul";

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
    : `Reading Calendar for ${year}: read on ${days.length} ${dayWord}${soFar}, ${pages.toLocaleString("en-US")} pages in total.`;
};

const isMouse = (event: React.SyntheticEvent): boolean =>
  "pointerType" in event.nativeEvent && event.nativeEvent.pointerType === "mouse";

/** The day button an event happened on, if any. */
const dayButtonOf = (target: EventTarget): HTMLButtonElement | null =>
  target instanceof Element ? target.closest<HTMLButtonElement>("button[data-date]") : null;

interface WeeksProps {
  weeks: (string | null)[][];
  months: { label: string; weekIndex: number }[];
  /** How many week columns the grid has; the weeks given may fill fewer. */
  columns: number;
  fitsWidth: boolean;
  renderDay: (date: string, style: React.CSSProperties) => React.ReactNode;
}

/**
 * Weeks as columns of Monday-first days, with month labels above and weekday labels in a first column.
 * The weekday labels are positioned out of the flow, so only the cells decide each row's height and every
 * row is the same; in "scroll" mode they stick to the left edge while the weeks scroll under them.
 */
const Weeks = ({ weeks, months, columns, fitsWidth, renderDay }: WeeksProps): React.ReactElement => (
  <div
    className="relative grid"
    style={{
      gridTemplateColumns: `${WEEKDAY_COLUMN_PX}px repeat(${columns}, ${fitsWidth ? "minmax(0, 1fr)" : `${CELL_SIZE_PX}px`})`,
      gridTemplateRows: `auto repeat(7, ${fitsWidth ? "auto" : `${CELL_SIZE_PX}px`})`,
      gap: CELL_GAP_PX,
      width: fitsWidth ? "100%" : WEEKDAY_COLUMN_PX + columns * STEP_PX,
    }}
  >
    {/* The corner above the weekday labels, so month labels scroll under it too */}
    <span aria-hidden className="bg-card sticky left-0 z-10" style={{ gridRow: 1, gridColumn: 1 }} />
    {months.map(({ label, weekIndex }) => (
      <span
        key={label}
        aria-hidden
        className="text-muted-foreground pb-0.5 text-[10px] leading-none whitespace-nowrap"
        style={{
          gridRow: 1,
          gridColumn: `${2 + weekIndex} / span ${Math.min(MONTH_LABEL_WEEKS, weeks.length - weekIndex)}`,
        }}
      >
        {label}
      </span>
    ))}
    {WEEKDAY_LABELS.map((label, dayIndex) => (
      <span
        key={`weekday-${dayIndex}`}
        aria-hidden
        className="bg-card text-muted-foreground sticky left-0 z-10 text-[10px] leading-none"
        style={{ gridRow: dayIndex + 2, gridColumn: 1 }}
      >
        <span className="absolute inset-y-0 left-0 flex items-center">{label}</span>
      </span>
    ))}
    {weeks.flatMap((week, weekIndex) =>
      week.map((date, dayIndex) =>
        date === null ? null : renderDay(date, { gridRow: dayIndex + 2, gridColumn: 2 + weekIndex }),
      ),
    )}
  </div>
);

/**
 * One year of days as Monday-first weeks, each shaded by its Pages Read relative to the year's other
 * reading days. Static by default; `interactive` lets the reader explore each day's detail.
 */
export const ReadingCalendarGrid = ({
  year,
  days,
  today,
  fit = "scroll",
  interactive = false,
  className,
}: ReadingCalendarGridProps): React.ReactElement => {
  const { weeks, months } = buildReadingCalendarWeeks(year);
  const daysByDate = new Map(days.map((day) => [day.date, day]));
  const fitsWidth = fit === "width";
  const lastDate = today ?? `${year}-12-31`;

  /** The day that takes the grid's single tab stop; until the reader moves, today or the last reading day. */
  const [focusedDate, setFocusedDate] = React.useState<string | null>(null);
  const tabStopDate =
    focusedDate ??
    today ??
    days.reduce<string | null>((latest, day) => (latest === null || day.date > latest ? day.date : latest), null) ??
    `${year}-01-01`;

  /** The day whose detail the popover shows; kept after closing so the closing popover keeps its text. */
  const [detailDate, setDetailDate] = React.useState<string | null>(null);
  const [detailOpen, setDetailOpen] = React.useState(false);
  const groupRef = React.useRef<HTMLDivElement>(null);
  // The popover is anchored to the day showing its detail: one popover for the whole grid, not one per day
  const [anchor, setAnchor] = React.useState<HTMLButtonElement | null>(null);

  const describeDay = (date: string, withBooks: boolean): ReturnType<typeof describeReadingCalendarDay> => {
    const day = daysByDate.get(date);
    return describeReadingCalendarDay({
      date,
      day: day ? { pages: day.pages, books: withBooks ? (day.books ?? []) : [] } : null,
      isFuture: false,
    });
  };

  const showDetail = (button: HTMLButtonElement): void => {
    setAnchor(button);
    setDetailDate(button.dataset.date ?? null);
    setDetailOpen(true);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const button = dayButtonOf(event.target);
    const date = button?.dataset.date;
    if (!date) return;
    const next = moveReadingCalendarFocus(date, event.key, { year, lastDate });
    if (next === null) return;

    event.preventDefault();
    const nextButton = groupRef.current?.querySelector<HTMLButtonElement>(`button[data-date="${next}"]`);
    if (!nextButton) return;
    setFocusedDate(next);
    nextButton.focus();
    // An open detail follows the keyboard to the next day
    if (detailOpen) showDetail(nextButton);
  };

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

  const renderDay = (date: string, style: React.CSSProperties): React.ReactNode => {
    const isFuture = today !== undefined && date > today;
    const shadeClass = cn(
      "block aspect-square w-full rounded-[3px]",
      isFuture ? FUTURE_CLASS : LEVEL_CLASSES[daysByDate.get(date)?.level ?? 0],
    );
    const dataProps = { "data-today": date === today ? "" : undefined };

    // Days not yet come have nothing to explore: no tab stop, and hidden from assistive technology
    if (!interactive || isFuture) {
      return <span key={date} aria-hidden className={shadeClass} style={style} {...dataProps} />;
    }

    return (
      // A plain button rather than ShadCN's Button: the cell is a 12px shaded square, and Button's padding,
      // sizing and variant styles would all need overriding to draw it
      <button
        key={date}
        type="button"
        data-date={date}
        {...dataProps}
        tabIndex={date === tabStopDate ? 0 : -1}
        // Only the tab stop names its books: the full detail is worked out for that one day, not all 365
        aria-label={describeDay(date, date === tabStopDate).label}
        className={cn(shadeClass, "focus-visible:ring-ring outline-none focus-visible:ring-2")}
        style={style}
      />
    );
  };

  const half = months.find(({ label }) => label === SECOND_HALF_MONTH)?.weekIndex ?? weeks.length;
  const halves = fitsWidth
    ? [
        { weeks: weeks.slice(0, half), start: 0 },
        { weeks: weeks.slice(half), start: half },
      ]
    : [{ weeks, start: 0 }];
  const columns = Math.max(...halves.map((part) => part.weeks.length));
  const grids = halves.map((part) => (
    <Weeks
      key={part.start}
      weeks={part.weeks}
      months={months
        .filter(({ weekIndex }) => weekIndex >= part.start && weekIndex < part.start + part.weeks.length)
        .map(({ label, weekIndex }) => ({ label, weekIndex: weekIndex - part.start }))}
      columns={columns}
      fitsWidth={fitsWidth}
      renderDay={renderDay}
    />
  ));

  const detail = detailDate ? describeDay(detailDate, true) : null;

  const body = interactive ? (
    <Popover
      open={detailOpen}
      onOpenChange={(open) => {
        if (!open) setDetailOpen(false);
      }}
    >
      {anchor && <PopoverAnchor virtualRef={{ current: anchor }} />}
      <div
        ref={groupRef}
        role="group"
        aria-label={`Days of ${year}`}
        className="flex flex-col gap-4"
        onFocus={(event) => {
          const date = dayButtonOf(event.target)?.dataset.date;
          if (date) setFocusedDate(date);
        }}
        onKeyDown={handleKeyDown}
        onPointerOver={(event) => {
          if (event.pointerType !== "mouse") return;
          const button = dayButtonOf(event.target);
          if (button) showDetail(button);
          else setDetailOpen(false);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setDetailOpen(false);
        }}
        onClick={(event) => {
          const button = dayButtonOf(event.target);
          // Hovering already opened it: a mouse click would only toggle it shut under the pointer
          if (!button || isMouse(event)) return;
          if (detailOpen && button.dataset.date === detailDate) setDetailOpen(false);
          else showDetail(button);
        }}
      >
        {grids}
      </div>
      <PopoverContent
        side="top"
        className="w-auto max-w-64 p-3 text-sm"
        // The detail has nothing to interact with, so focus stays on the day
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        // The days open, move and close the detail themselves; only interaction elsewhere dismisses it
        onInteractOutside={(event) => {
          if (event.target instanceof Node && groupRef.current?.contains(event.target)) event.preventDefault();
        }}
      >
        {detail && (
          <>
            <p className="font-medium">{detail.date}</p>
            <p className="text-muted-foreground">{detail.summary}</p>
            {detail.books.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1">
                {detail.books.map((book) => (
                  <li key={book.id} className="flex justify-between gap-3">
                    <span className="truncate">{book.title}</span>
                    <span className="text-muted-foreground shrink-0 tabular-nums">{book.pages}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  ) : (
    <div aria-hidden className="flex flex-col gap-4">
      {grids}
    </div>
  );

  return (
    <figure className={cn("flex w-full flex-col gap-3", className)}>
      <figcaption className="sr-only">{describeYear(year, days, today)}</figcaption>
      {fitsWidth ? (
        body
      ) : (
        <div ref={scrollToToday} className="min-w-0 overflow-x-auto pb-2">
          {body}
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
