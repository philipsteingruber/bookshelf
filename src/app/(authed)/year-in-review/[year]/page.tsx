"use client";

import { use } from "react";

import { RedirectToSignIn, useAuth } from "@clerk/nextjs";
import { skipToken } from "@tanstack/react-query";

import ErrorState from "@/components/error-state";
import LoadingState from "@/components/loading-state";
import Story from "@/components/year-in-review/story";
import YearPicker from "@/components/year-in-review/year-picker";
import { IN_PROGRESS_SUFFIX } from "@/lib/year-in-review/in-progress-label";
import { MINIMUM_FINISHED_BOOKS, parseReviewYear } from "@/lib/year-in-review/year-in-review";
import { trpc } from "@/trpc/client";

const Page = ({ params }: { params: Promise<{ year: string }> }): React.ReactElement => {
  const { year: yearParam } = use(params);
  const year = parseReviewYear(yearParam);
  const { isSignedIn, isLoaded } = useAuth();

  const reviewQuery = trpc.yearInReview.getReview.useQuery(year ?? skipToken, {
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
        message={`There's no Year in Review for that year. A year needs at least ${MINIMUM_FINISHED_BOOKS} finished books.`}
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
          {review.isInProgress && <span className="text-muted-foreground font-medium"> {IN_PROGRESS_SUFFIX}</span>}
        </h1>
        {yearsQuery.isError && (
          <p role="alert" className="text-destructive text-sm">
            Couldn&apos;t load other years.
          </p>
        )}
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
