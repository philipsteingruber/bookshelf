"use client";

import { formatInTimeZone } from "date-fns-tz";
import { Bar, CartesianGrid, Cell, ComposedChart, Line, XAxis, YAxis } from "recharts";

import type { ChartConfig } from "@/components/ui/chart";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import type { WeeklyPages } from "@/lib/reading";

import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";

const chartConfig = {
  pages: { label: "Pages", color: "var(--chart-1)" },
  rollingAverage: { label: "4-week average", color: "var(--foreground)" },
} satisfies ChartConfig;

/** The current week is still going, so its bar is drawn lighter. */
const CURRENT_WEEK_OPACITY = 0.45;

/** "Mar 9" for the week starting that Monday; the key is a calendar date, so it is read in UTC. */
const formatWeekStart = (weekStart: string): string => formatInTimeZone(`${weekStart}T00:00:00Z`, "UTC", "MMM d");

const WeeklyPagesChart = ({
  weeks,
  isPending,
}: {
  weeks: WeeklyPages[] | undefined;
  isPending: boolean;
}): React.ReactElement => {
  const hasReading = weeks?.some((week) => week.pages > 0) ?? false;
  const data = (weeks ?? []).map((week) => ({
    ...week,
    label: formatWeekStart(week.weekStart),
    // Recharts leaves a gap in the line for undefined values
    rollingAverage: week.rollingAverage ?? undefined,
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Weekly pages read</CardTitle>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <Skeleton className="h-60 w-full" />
        ) : !hasReading ? (
          <p className="text-muted-foreground flex h-60 items-center justify-center text-center text-sm">
            No reading in the last 12 weeks.
          </p>
        ) : (
          <>
            <ChartContainer config={chartConfig} className="aspect-auto h-60 w-full">
              <ComposedChart data={data} accessibilityLayer>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" />
                <YAxis tickLine={false} axisLine={false} tickMargin={8} width={36} allowDecimals={false} />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      labelFormatter={(_, payload) => {
                        const week = payload?.[0]?.payload as (typeof data)[number] | undefined;
                        return week ? `Week of ${week.label}${week.isCurrentWeek ? " (so far)" : ""}` : "";
                      }}
                      formatter={(value, name) => [
                        Math.round(Number(value)).toLocaleString(),
                        chartConfig[name as keyof typeof chartConfig]?.label ?? name,
                      ]}
                    />
                  }
                />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar dataKey="pages" fill="var(--color-pages)" radius={[4, 4, 0, 0]} maxBarSize={24}>
                  {data.map((week) => (
                    <Cell key={week.weekStart} fillOpacity={week.isCurrentWeek ? CURRENT_WEEK_OPACITY : 1} />
                  ))}
                </Bar>
                <Line
                  dataKey="rollingAverage"
                  type="monotone"
                  stroke="var(--color-rollingAverage)"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                />
              </ComposedChart>
            </ChartContainer>
            <table className="sr-only">
              <caption>Pages read per week</caption>
              <thead>
                <tr>
                  <th>Week of</th>
                  <th>Pages</th>
                  <th>4-week average</th>
                </tr>
              </thead>
              <tbody>
                {data.map((week) => (
                  <tr key={week.weekStart}>
                    <td>{week.label}</td>
                    <td>{week.pages}</td>
                    <td>{week.rollingAverage === undefined ? "" : Math.round(week.rollingAverage)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default WeeklyPagesChart;
