import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";

import { type ChartConfig, ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import {
  aggregateByDay,
  ensureZeroBaseline,
  formatRelativeDateCompact,
  formatRelativeDatePrecise,
  projectProgress,
} from "@/lib/reading";
import type { ReadingProgressWithProgressSinceLast } from "@/lib/types";
import { cn } from "@/lib/utils";

const chartConfig = {
  progress: {
    label: "Progress",
    color: "var(--chart-1)",
  },
  trend: {
    label: "Projected",
    color: "var(--chart-2)",
  },
} satisfies ChartConfig;

const ReadingProgressHistoryGraph = ({
  readingHistory,
  currentProgress,
  averagePace,
  className,
  timezone,
}: {
  readingHistory: ReadingProgressWithProgressSinceLast[];
  currentProgress: number;
  averagePace: number;
  className?: string;
  timezone: string;
}): React.ReactElement => {
  const aggregatedData = aggregateByDay(readingHistory, timezone);
  // Add synthetic 0% baseline for display (visual anchor only)
  const displayData = ensureZeroBaseline(aggregatedData);

  // Check minimum data (use real data count, not including synthetic entry)
  if (aggregatedData.length < 3) {
    return (
      <div className="bg-card flex h-[320px] w-full items-center justify-center rounded-xl border">
        <div className="px-4 text-center">
          <p className="text-foreground text-lg font-semibold">Keep tracking your progress!</p>
          <p className="text-muted-foreground mt-2 text-sm">
            Your reading trend will appear after reading for {3 - aggregatedData.length} more{" "}
            {aggregatedData.length === 2 ? "day" : "days"}.
          </p>
        </div>
      </div>
    );
  }

  const lastEntryDate = aggregatedData[aggregatedData.length - 1].createdAt;
  const projection = projectProgress(currentProgress, averagePace, lastEntryDate);

  const chartData: { date: string; tooltipDate: string; progress?: number; trend?: number }[] = [
    ...displayData.map((entry, index) => ({
      date: formatRelativeDateCompact(entry.createdAt),
      tooltipDate: formatRelativeDatePrecise(entry.createdAt),
      progress: entry.progress,
      // The dashed line starts at the last entry, so it connects to the progress line
      trend: projection.length > 0 && index === displayData.length - 1 ? currentProgress : undefined,
    })),
    ...projection.map((point) => ({
      date: formatRelativeDateCompact(point.date),
      tooltipDate: formatRelativeDatePrecise(point.date),
      trend: point.progress,
    })),
  ];

  return (
    <div className={cn("bg-card h-[320px] w-full min-w-0 rounded-xl border p-4", className)}>
      <ChartContainer config={chartConfig} className="h-full w-full">
        <LineChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
          <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} className="text-xs" />
          <YAxis
            domain={[0, 100]}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tickFormatter={(value) => `${value}%`}
            className="text-xs"
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                labelKey="tooltipDate"
                formatter={(value, name) => {
                  if (name === "progress") {
                    return [`${parseFloat(value as string).toFixed(1)}% `, "Progress"];
                  }
                  if (name === "trend") {
                    return [`${parseFloat(value as string).toFixed(1)}% `, "Projected"];
                  }
                  return [value, name];
                }}
              />
            }
          />
          <ReferenceLine y={100} stroke="hsl(var(--muted-foreground))" strokeWidth={1.5} strokeOpacity={0.5} />
          <Line
            type="monotone"
            dataKey="progress"
            stroke="var(--color-progress)"
            strokeWidth={2}
            dot={{
              fill: "var(--color-progress)",
              r: 4,
            }}
            activeDot={{
              r: 6,
            }}
          />
          <Line
            type="monotone"
            dataKey="trend"
            stroke="var(--color-trend)"
            strokeWidth={2}
            strokeDasharray="5 5"
            dot={false}
          />
        </LineChart>
      </ChartContainer>
    </div>
  );
};

export default ReadingProgressHistoryGraph;
