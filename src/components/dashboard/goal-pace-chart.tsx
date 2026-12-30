"use client";

import { formatInTimeZone } from "date-fns-tz";
import { CartesianGrid, ComposedChart, Line, XAxis, YAxis } from "recharts";

import type { ChartConfig } from "@/components/ui/chart";
import { ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { expandGoalPace } from "@/lib/reading";
import type { GoalPace } from "@/lib/reading";

import ChartCard, { CHART_AXIS_PROPS } from "@/components/shared/chart-card";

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
}: {
  goalPace: GoalPace | undefined;
  isPending: boolean;
}): React.ReactElement => {
  const data = goalPace ? expandGoalPace(goalPace) : [];
  const monthStarts = data.filter((point) => point.date.endsWith("-01")).map((point) => point.date);
  const changeDays = data.filter(
    (point, index) => point.finished !== undefined && point.finished !== data[index - 1]?.finished,
  );

  return (
    <ChartCard
      title="Goal pace"
      config={chartConfig}
      isPending={isPending || !goalPace}
      tableCaption={`Finished books against a goal of ${goalPace?.goal}`}
      tableHeaders={["Date", "Finished books", "Expected"]}
      tableRows={changeDays.map((point) => ({
        key: point.date,
        cells: [formatDate(point.date), point.finished ?? "", formatCount(point.expected)],
      }))}
    >
      <ComposedChart data={data} accessibilityLayer>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" ticks={monthStarts} tickFormatter={formatDate} {...CHART_AXIS_PROPS} interval={0} />
        <YAxis {...CHART_AXIS_PROPS} width={36} allowDecimals={false} />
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
        {/* The drawn line: a point only on finish days, joined smoothly across the days between */}
        <Line
          dataKey="line"
          name="finished"
          type="monotone"
          stroke="var(--color-finished)"
          strokeWidth={2}
          dot={false}
          activeDot={false}
          connectNulls
          tooltipType="none"
        />
        {/* Invisible: carries the count of every day to the tooltip. No hover dot: the count steps between finish
            days, so a dot on it would float off the smoothed line. */}
        <Line dataKey="finished" type="linear" stroke="transparent" dot={false} activeDot={false} legendType="none" />
      </ComposedChart>
    </ChartCard>
  );
};

export default GoalPaceChart;
