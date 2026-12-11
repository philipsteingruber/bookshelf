"use client";

import React from "react";

import { AlertCircleIcon } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/trpc/client";

import { ReadingCalendarDayCell } from "./reading-calendar-day-cell";
import { ReadingCalendarGrid } from "./reading-calendar-grid";

/** The current year's Reading Calendar, for the History page. */
const ReadingCalendarCard = (): React.ReactElement => {
  const { data, isPending, isError } = trpc.user.getReadingCalendar.useQuery();

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Reading Calendar</CardTitle>
        <CardDescription>
          {data
            ? `Pages Read each day in ${data.year}, shaded against your other reading days. Hover or tap a day for its books.`
            : "Pages Read each day this year."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <Skeleton className="h-36 w-full" />
        ) : isError ? (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertTitle>The Reading Calendar couldn&apos;t be loaded</AlertTitle>
            <AlertDescription>Try refreshing the page.</AlertDescription>
          </Alert>
        ) : (
          <ReadingCalendarGrid
            year={data.year}
            days={data.days}
            today={data.today}
            renderCell={(context) => <ReadingCalendarDayCell {...context} />}
          />
        )}
      </CardContent>
    </Card>
  );
};

export default ReadingCalendarCard;
