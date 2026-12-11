"use client";

import React from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ReadingCalendarDayBook } from "@/lib/reading";
import { describeReadingCalendarDay } from "@/lib/reading";

import type { ReadingCalendarCellContext, ReadingCalendarGridDay } from "./reading-calendar-grid";

/** A Reading Calendar day that names the books read on it. */
export interface ReadingCalendarDetailDay extends ReadingCalendarGridDay {
  books: ReadingCalendarDayBook[];
}

const isMouse = (event: React.SyntheticEvent): boolean =>
  "pointerType" in event.nativeEvent && event.nativeEvent.pointerType === "mouse";

/**
 * One Reading Calendar day that shows its date, Pages Read and books: on hover with a mouse, and on tap
 * or keyboard activation, dismissed by tapping elsewhere or Escape. A popover rather than a tooltip, as
 * tooltips never open on touch.
 */
export const ReadingCalendarDayCell = ({
  date,
  day,
  isFuture,
  cell,
}: ReadingCalendarCellContext<ReadingCalendarDetailDay>): React.ReactElement => {
  const [open, setOpen] = React.useState(false);
  const detail = describeReadingCalendarDay({ date, day, isFuture });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={detail.label}
          className="focus-visible:ring-ring flex w-full rounded-[3px] outline-none focus-visible:ring-2"
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setOpen(true);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") setOpen(false);
          }}
          onClick={(event) => {
            // Hovering already opened it: a mouse click would only toggle it shut under the pointer
            if (isMouse(event)) event.preventDefault();
          }}
        >
          {cell}
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        className="w-auto max-w-64 p-3 text-sm"
        // The detail has nothing to interact with, so focus stays on the day
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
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
      </PopoverContent>
    </Popover>
  );
};
