"use client";

import { use } from "react";

import { RedirectToSignIn, useAuth } from "@clerk/nextjs";

import ErrorState from "@/components/error-state";
import LoadingState from "@/components/loading-state";
import Story from "@/components/year-in-review/story";
import YearPicker from "@/components/year-in-review/year-picker";
import { trpc } from "@/trpc/client";

const parseYear = (value: string): number | null => {
  if (!/^\d{4}$/.test(value)) return null;
  return parseInt(value, 10);
};

const Page = ({ params }: { params: Promise<{ year: string }> }): React.ReactElement => {
  const { year: yearParam } = use(params);
  const year = parseYear(yearParam);
  const { isSignedIn, isLoaded } = useAuth();

  const reviewQuery = trpc.yearInReview.getReview.useQuery(year ?? 0, {
    enabled: year != null,
    retry: (failureCount, error) => error.data?.code !== "NOT_FOUND" && failureCount < 3,
  });
  const yearsQuery = trpc.yearInReview.getEligibleYears.useQuery();

  if (!isLoaded) {
    return <LoadingState />;
  }
  if (!isSignedIn) {
    return <RedirectToSignIn />;
  }
  if (year == null || reviewQuery.error?.data?.code === "NOT_FOUND") {
    return (
      <ErrorState
        message="There's no Year in Review for that year. A year needs at least five finished books."
        linkText="Back to your dashboard"
        href="/dashboard"
      />
    );
  }
  if (reviewQuery.isError) {
    return <ErrorState code={reviewQuery.error.data?.code} message={reviewQuery.error.message} />;
  }
  if (reviewQuery.isPending) {
    return <LoadingState />;
  }

  const review = reviewQuery.data;

  return (
    <div className="flex h-full w-full flex-col items-center gap-6 px-4 py-6 sm:px-16 sm:py-10">
      <div className="flex w-full max-w-2xl flex-col items-center justify-between gap-3 sm:flex-row">
        <h1 className="text-2xl font-bold">
          Year in Review {review.year}
          {review.isInProgress && <span className="text-muted-foreground font-medium"> so far</span>}
        </h1>
        {yearsQuery.data && (
          <YearPicker year={review.year} years={yearsQuery.data.years} currentYear={yearsQuery.data.currentYear} />
        )}
      </div>
      <div className="w-full max-w-2xl">
        <Story key={review.year} review={review} />
      </div>
    </div>
  );
};

export default Page;
