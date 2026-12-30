"use client";

import { Bar, BarChart, CartesianGrid, Cell, XAxis, YAxis } from "recharts";

import type { ChartConfig } from "@/components/ui/chart";
import { ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { BooksPerMonth } from "@/lib/reading";

import ChartCard, { CHART_AXIS_PROPS } from "@/components/shared/chart-card";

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
    <ChartCard
      title="Books finished per month"
      config={chartConfig}
      isPending={isPending}
      tableCaption="Books finished per month"
      tableHeaders={["Month", String(year), ...(showLastYear ? [String(year - 1)] : [])]}
      tableRows={data.map((entry) => ({
        key: String(entry.month),
        cells: [
          entry.isCurrentMonth ? `${entry.label} (so far)` : entry.label,
          entry.thisYear,
          ...(showLastYear ? [entry.lastYear] : []),
        ],
      }))}
    >
      <BarChart data={data} accessibilityLayer barGap={2}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" {...CHART_AXIS_PROPS} interval={0} />
        <YAxis {...CHART_AXIS_PROPS} width={28} allowDecimals={false} />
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
    </ChartCard>
  );
};

export default BooksPerMonthChart;
