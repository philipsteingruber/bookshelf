"use client";

import { Suspense } from "react";

import { RedirectToSignIn, useAuth } from "@clerk/nextjs";
import { useQueryStates } from "nuqs";

import PageHeader from "@/components/layout/page-header";
import LoadingState from "@/components/shared/loading-state";
import PeriodPicker from "@/components/stats/period-picker";
import PeriodStatsView from "@/components/stats/period-stats-view";
import { Card, CardContent } from "@/components/ui/card";
import { MultiSelect } from "@/components/ui/multi-select";
import { Skeleton } from "@/components/ui/skeleton";
import { statsSearchParams } from "@/lib/schemas/url-state";
import { trpc } from "@/trpc/client";

/**
 * Reading stats for a chosen Period and Genre filter, both kept in the URL, which Next.js can only read inside a
 * Suspense boundary.
 */
const StatsContent = (): React.ReactElement => {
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

const StatsPage = (): React.ReactElement => {
  return (
    <>
      <PageHeader title="Stats" description="Your reading over any period, optionally for chosen Genres." />
      <Suspense fallback={<LoadingState />}>
        <StatsContent />
      </Suspense>
    </>
  );
};

export default StatsPage;
