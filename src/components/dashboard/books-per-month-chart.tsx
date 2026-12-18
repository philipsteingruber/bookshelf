"use client";

import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";

import type { ChartConfig } from "@/components/ui/chart";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import type { BooksPerMonth } from "@/lib/reading";

import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";

/** The current month is still going, so its bars are drawn lighter. */
const CURRENT_MONTH_OPACITY = 0.45;

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const BooksPerMonthChart = ({
  booksPerMonth,
  isPending,
}: {
  booksPerMonth: BooksPerMonth | undefined;
  isPending: boolean;
}): React.ReactElement => {
  const year = booksPerMonth?.year ?? 0;
  const showLastYear = booksPerMonth?.lastYearHasBooks ?? false;
  const chartConfig = {
    thisYear: { label: String(year), color: "var(--chart-1)" },
    lastYear: { label: String(year - 1), color: "var(--muted-foreground)" },
  } satisfies ChartConfig;
  const data = (booksPerMonth?.months ?? []).map((entry) => ({
    ...entry,
    label: MONTH_LABELS[entry.month - 1],
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-semibold">Books finished per month</CardTitle>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <Skeleton className="h-60 w-full" />
        ) : (
          <>
            <ChartContainer config={chartConfig} className="aspect-auto h-60 w-full">
              <BarChart data={data} accessibilityLayer barGap={2}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} interval={0} />
                <YAxis tickLine={false} axisLine={false} tickMargin={8} width={28} allowDecimals={false} />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      labelFormatter={(_, payload) => {
                        const entry = payload?.[0]?.payload as (typeof data)[number] | undefined;
                        return entry ? `${entry.label}${entry.isCurrentMonth ? " (so far)" : ""}` : "";
                      }}
                    />
                  }
                />
                <ChartLegend content={<ChartLegendContent />} />
                {showLastYear && (
                  <Bar dataKey="lastYear" fill="var(--color-lastYear)" radius={[4, 4, 0, 0]} maxBarSize={12}>
                    {data.map((entry) => (
                      <Cell key={entry.month} fillOpacity={entry.isCurrentMonth ? CURRENT_MONTH_OPACITY : 1} />
                    ))}
                  </Bar>
                )}
                <Bar dataKey="thisYear" fill="var(--color-thisYear)" radius={[4, 4, 0, 0]} maxBarSize={12}>
                  {data.map((entry) => (
                    <Cell key={entry.month} fillOpacity={entry.isCurrentMonth ? CURRENT_MONTH_OPACITY : 1} />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
            <table className="sr-only">
              <caption>Books finished per month</caption>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>{year}</th>
                  {showLastYear && <th>{year - 1}</th>}
                </tr>
              </thead>
              <tbody>
                {data.map((entry) => (
                  <tr key={entry.month}>
                    <td>{entry.isCurrentMonth ? `${entry.label} (so far)` : entry.label}</td>
                    <td>{entry.thisYear}</td>
                    {showLastYear && <td>{entry.lastYear}</td>}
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

export default BooksPerMonthChart;
