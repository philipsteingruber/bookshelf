"use client";

import { RedirectToSignIn, useAuth } from "@clerk/nextjs";
import { BookIcon, FileTextIcon, StarIcon } from "lucide-react";
import { useQueryStates } from "nuqs";

import DashboardCard from "@/components/dashboard/dashboard-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { MultiSelect } from "@/components/ui/multi-select";
import { Skeleton } from "@/components/ui/skeleton";
import type { PeriodStats } from "@/lib/period-stats/period-stats";
import { statsSearchParams } from "@/lib/schemas/url-state";
import { trpc } from "@/trpc/client";

import PeriodBarChart from "./period-bar-chart";
import PeriodPicker, { formatDay } from "./period-picker";

const pluralBooks = (count: number): string => `${count} ${count === 1 ? "book" : "books"}`;

/** Reading stats for a chosen Period and Genre filter, both kept in the URL. */
const StatsPage = (): React.ReactElement => {
  const { isSignedIn } = useAuth();
  const [{ period, genres }, setParams] = useQueryStates(statsSearchParams, { history: "push" });
  const { data: options } = trpc.stats.getOptions.useQuery();
  const { data: stats, isPending, isError, error } = trpc.stats.getPeriodStats.useQuery({ period, genres });

  if (!isSignedIn) {
    return <RedirectToSignIn />;
  }

  const genreOptions = (options?.genres ?? []).map((name) => ({ value: name, label: name }));

  return (
    <div className="flex w-full flex-col items-center gap-6 px-4 pb-8 md:px-8">
      <Card className="w-full max-w-5xl">
        <CardContent className="flex flex-col gap-4 md:flex-row md:items-center">
          <PeriodPicker
            period={period}
            years={options?.years ?? []}
            onChange={(newPeriod) => setParams({ period: newPeriod })}
          />
          <MultiSelect
            options={genreOptions}
            value={genres}
            onChange={(newGenres) => setParams({ genres: newGenres })}
            placeholder="Any Genre"
            searchPlaceholder="Search Genres, e.g. Fantasy"
            emptyMessage="No matching Genre."
            className="md:flex-1"
          />
        </CardContent>
      </Card>
      {isError ? (
        <p className="text-destructive">Error loading stats: {error.message}</p>
      ) : isPending ? (
        <Skeleton className="h-96 w-full max-w-5xl" />
      ) : (
        <PeriodStatsView stats={stats} />
      )}
    </div>
  );
};

const PeriodStatsView = ({ stats }: { stats: PeriodStats }): React.ReactElement => {
  const { period, booksFinished, pagesRead, averageRating, topAuthors, topGenres, finishedBooksChart, pagesReadChart } =
    stats;
  const span =
    period.from === period.to ? formatDay(period.from) : `${formatDay(period.from)} – ${formatDay(period.to)}`;

  return (
    <div className="flex w-full max-w-5xl flex-col gap-4">
      <p className="text-muted-foreground text-sm">{span}</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <DashboardCard header="Books finished" value={booksFinished} footer="Finished Books" icon={BookIcon} />
        <DashboardCard header="Pages Read" value={pagesRead} footer="Across every book read" icon={FileTextIcon} />
        {averageRating !== undefined && (
          <DashboardCard
            header="Average rating"
            value={averageRating.toFixed(1)}
            footer="Of the rated Finished Books"
            icon={StarIcon}
          />
        )}
      </div>
      {booksFinished === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>Nothing finished in this period</EmptyTitle>
            <EmptyDescription>Pick a longer period or clear the Genre filter.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {topAuthors && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm font-semibold">
                    {topAuthors.authors.length === 1 ? "Top author" : "Top authors"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-1">
                  {topAuthors.authors.map((name) => (
                    <span key={name} className="text-lg font-semibold">
                      {name}
                    </span>
                  ))}
                  <span className="text-muted-foreground text-sm">
                    {pluralBooks(topAuthors.bookCount)} finished{topAuthors.authors.length > 1 && " each"}
                  </span>
                </CardContent>
              </Card>
            )}
            {topGenres && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm font-semibold">
                    {topGenres.genres.length === 1 ? "Top genre" : "Top genres"}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ol className="flex flex-col gap-1">
                    {topGenres.genres.map(({ name, bookCount }) => (
                      <li key={name} className="flex items-baseline justify-between gap-4">
                        <span className="text-lg font-semibold">{name}</span>
                        <span className="text-muted-foreground text-sm">{pluralBooks(bookCount)}</span>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>
            )}
          </div>
          {finishedBooksChart && <PeriodBarChart chart={finishedBooksChart} measure="Books finished" />}
        </>
      )}
      {pagesReadChart && <PeriodBarChart chart={pagesReadChart} measure="Pages Read" />}
    </div>
  );
};

export default StatsPage;
