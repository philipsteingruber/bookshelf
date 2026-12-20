"use client";

import { format, parse } from "date-fns";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import ChartCard, { CHART_AXIS_PROPS } from "@/components/dashboard/chart-card";
import type { ChartConfig } from "@/components/ui/chart";
import { ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import type { ChartGranularity, PeriodChart } from "@/lib/period-stats/period-stats";

/** How each bar's key reads on the axis, and what the chart's title calls the bar. */
const GRANULARITY_DISPLAY: Record<ChartGranularity, { label: (key: string) => string; unit: string }> = {
  day: { label: (key) => format(parse(key, "yyyy-MM-dd", new Date(0)), "d MMM"), unit: "day" },
  month: { label: (key) => format(parse(key, "yyyy-MM", new Date(0)), "MMM yyyy"), unit: "month" },
  year: { label: (key) => key, unit: "year" },
};

/** One Stats page chart: a bar per day, month or year of the Period, e.g. "Pages Read per day". */
const PeriodBarChart = ({ chart, measure }: { chart: PeriodChart; measure: string }): React.ReactElement => {
  const { label, unit } = GRANULARITY_DISPLAY[chart.granularity];
  const data = chart.bars.map(({ key, value }) => ({ key, value, label: label(key) }));
  const title = `${measure} per ${unit}`;
  const chartConfig = { value: { label: measure, color: "var(--chart-1)" } } satisfies ChartConfig;

  return (
    <ChartCard
      title={title}
      config={chartConfig}
      isPending={false}
      tableCaption={title}
      tableHeaders={[unit.charAt(0).toUpperCase() + unit.slice(1), measure]}
      tableRows={data.map(({ key, label: barLabel, value }) => ({ key, cells: [barLabel, value] }))}
    >
      <BarChart data={data} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" {...CHART_AXIS_PROPS} minTickGap={8} />
        <YAxis {...CHART_AXIS_PROPS} width={40} allowDecimals={false} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]} maxBarSize={24} />
      </BarChart>
    </ChartCard>
  );
};

export default PeriodBarChart;
