"use client";

import { formatInTimeZone } from "date-fns-tz";
import { CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";

import { Button } from "@/components/ui/button";
import type { ChartConfig } from "@/components/ui/chart";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import type { GoalPace } from "@/lib/reading";

import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";

const chartConfig = {
  finished: { label: "Finished books", color: "var(--chart-1)" },
  expected: { label: "Expected", color: "var(--muted-foreground)" },
} satisfies ChartConfig;

/** "Mar 9"; the date is a calendar date, so it is read in UTC. */
const formatDate = (date: string): string => formatInTimeZone(`${date}T00:00:00Z`, "UTC", "MMM d");

const formatCount = (value: number): string => (Math.round(value * 10) / 10).toLocaleString();

const GoalPaceChart = ({
  goalPace,
  isPending,
  onSetGoal,
}: {
  goalPace: GoalPace | undefined;
  isPending: boolean;
  onSetGoal: () => void;
}): React.ReactElement => {
  const data = (goalPace?.points ?? []).map((point) => ({
    ...point,
    // Recharts leaves a gap in the line for undefined values
    finished: point.finished ?? undefined,
    expected: point.expected ?? undefined,
  }));
  const monthStarts = data.filter((point) => point.date.endsWith("-01")).map((point) => point.date);
  const changeDays = data.filter(
    (point, index) => point.finished !== undefined && point.finished !== data[index - 1]?.finished,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Goal pace</CardTitle>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <Skeleton className="h-60 w-full" />
        ) : goalPace?.goal == null ? (
          <div className="text-muted-foreground flex h-60 flex-col items-center justify-center gap-3 text-center text-sm">
            <p>No reading goal for this year.</p>
            <Button variant="outline" size="sm" onClick={onSetGoal}>
              Set a goal
            </Button>
          </div>
        ) : (
          <>
            <ChartContainer config={chartConfig} className="aspect-auto h-60 w-full">
              <ComposedChart data={data} accessibilityLayer>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="date"
                  ticks={monthStarts}
                  tickFormatter={formatDate}
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  interval={0}
                />
                <YAxis tickLine={false} axisLine={false} tickMargin={8} width={36} allowDecimals={false} />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      labelFormatter={(_, payload) => {
                        const date = (payload?.[0]?.payload as { date?: string } | undefined)?.date;
                        return date ? formatDate(date) : "";
                      }}
                      formatter={(value, name) => [
                        formatCount(Number(value)),
                        chartConfig[name as keyof typeof chartConfig]?.label ?? name,
                      ]}
                    />
                  }
                />
                <ChartLegend content={<ChartLegendContent />} />
                <Line
                  dataKey="expected"
                  type="linear"
                  stroke="var(--color-expected)"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={{ r: 4 }}
                />
                <Line
                  dataKey="finished"
                  type="stepAfter"
                  stroke="var(--color-finished)"
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4 }}
                  connectNulls={false}
                />
              </ComposedChart>
            </ChartContainer>
            <table className="sr-only">
              <caption>{`Finished books against a goal of ${goalPace.goal}`}</caption>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Finished books</th>
                  <th>Expected</th>
                </tr>
              </thead>
              <tbody>
                {changeDays.map((point) => (
                  <tr key={point.date}>
                    <td>{formatDate(point.date)}</td>
                    <td>{point.finished}</td>
                    <td>{point.expected === undefined ? "" : formatCount(point.expected)}</td>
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

export default GoalPaceChart;
