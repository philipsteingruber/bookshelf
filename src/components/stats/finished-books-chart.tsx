"use client";

import { format, parse } from "date-fns";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import ChartCard, { CHART_AXIS_PROPS } from "@/components/dashboard/chart-card";
import type { ChartConfig } from "@/components/ui/chart";
import { ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { FinishedBooksChart as FinishedBooksChartData } from "@/lib/period-stats/period-stats";

const chartConfig = { count: { label: "Books finished", color: "var(--chart-1)" } } satisfies ChartConfig;

/** "Mar 2025" for a month bar (YYYY-MM), the year itself for a year bar. */
const barLabel = (key: string, granularity: FinishedBooksChartData["granularity"]): string =>
  granularity === "month" ? format(parse(key, "yyyy-MM", new Date(0)), "MMM yyyy") : key;

/** Finished Books over a Period: one bar per month, or per year for Periods longer than two years. */
const FinishedBooksChart = ({ chart }: { chart: FinishedBooksChartData }): React.ReactElement => {
  const data = chart.bars.map(({ key, count }) => ({ key, count, label: barLabel(key, chart.granularity) }));
  const title = chart.granularity === "month" ? "Books finished per month" : "Books finished per year";

  return (
    <ChartCard
      title={title}
      config={chartConfig}
      isPending={false}
      tableCaption={title}
      tableHeaders={[chart.granularity === "month" ? "Month" : "Year", "Books finished"]}
      tableRows={data.map(({ key, label, count }) => ({ key, cells: [label, count] }))}
    >
      <BarChart data={data} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" {...CHART_AXIS_PROPS} minTickGap={8} />
        <YAxis {...CHART_AXIS_PROPS} width={28} allowDecimals={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="count" fill="var(--color-count)" radius={[4, 4, 0, 0]} maxBarSize={24} />
      </BarChart>
    </ChartCard>
  );
};

export default FinishedBooksChart;
