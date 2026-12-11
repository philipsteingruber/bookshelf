"use client";

import React from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/trpc/client";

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
            ? `Pages Read each day in ${data.year}, shaded against your other reading days.`
            : "Pages Read each day this year."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <Skeleton className="h-36 w-full" />
        ) : isError ? (
          <p className="text-destructive text-sm">
            The Reading Calendar couldn&apos;t be loaded. Try refreshing the page.
          </p>
        ) : (
          <ReadingCalendarGrid year={data.year} days={data.days} today={data.today} />
        )}
      </CardContent>
    </Card>
  );
};

export default ReadingCalendarCard;
