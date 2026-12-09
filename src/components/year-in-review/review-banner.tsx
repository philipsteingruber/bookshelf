"use client";

import { ArrowRightIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useTimezone } from "@/hooks/ui";
import { getBannerReviewYear } from "@/lib/year-in-review/banner";
import { trpc } from "@/trpc/client";

/** Seasonal dashboard banner pointing to the relevant Year in Review (December and January only). */
const ReviewBanner = (): React.ReactElement | null => {
  const timezone = useTimezone();
  const { data } = trpc.yearInReview.getEligibleYears.useQuery();

  // A pending or failed query just hides the banner: it is a nudge, not core dashboard content.
  if (!data) return null;

  const year = getBannerReviewYear({ now: new Date(), timezone, eligibleYears: data.years });
  if (year === null) return null;

  return (
    <Alert className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <SparklesIcon className="mt-0.5 size-4 shrink-0" />
        <div>
          <AlertTitle>Your {year} Year in Review is ready</AlertTitle>
          <AlertDescription>
            {year === data.currentYear ? "See how your year is shaping up so far." : "Look back at what you read."}
          </AlertDescription>
        </div>
      </div>
      <Button asChild size="sm" className="self-start sm:self-auto">
        <Link href={`/year-in-review/${year}`}>
          View review
          <ArrowRightIcon />
        </Link>
      </Button>
    </Alert>
  );
};

export default ReviewBanner;
