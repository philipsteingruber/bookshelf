"use client";

import { isXlOrWider, useMeasuredBreakPoint } from "@/hooks/ui";
import { trpc } from "@/trpc/client";

import BooksPerMonthChart from "./books-per-month-chart";
import GoalPaceChart from "./goal-pace-chart";
import WeeklyPagesChart from "./weekly-pages-chart";

/** The query lives here, so it exists only while the row is on screen. */
const DashboardChartsRow = ({ includePrivate }: { includePrivate: boolean }): React.ReactElement | null => {
  const { data, isPending, isError } = trpc.user.getDashboardCharts.useQuery({ includePrivate });

  if (isError) return <p className="text-muted-foreground text-sm">The charts could not be loaded.</p>;

  return (
    <div className="grid grid-cols-3 gap-4">
      <WeeklyPagesChart weeks={data?.weeklyPages} isPending={isPending} />
      <GoalPaceChart goalPace={data?.goalPace} isPending={isPending} />
      <BooksPerMonthChart booksPerMonth={data?.booksPerMonth} isPending={isPending} />
    </div>
  );
};

/**
 * The dashboard's row of trend charts, drawn from the xl breakpoint up. Until the window is measured the row
 * is left out, so a small screen never sends the chart query on its first render.
 */
const DashboardCharts = ({ includePrivate }: { includePrivate: boolean }): React.ReactElement | null => {
  const breakPoint = useMeasuredBreakPoint();

  if (breakPoint === undefined || !isXlOrWider(breakPoint)) return null;

  return <DashboardChartsRow includePrivate={includePrivate} />;
};

export default DashboardCharts;
