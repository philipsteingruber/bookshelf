"use client";

import { skipToken } from "@tanstack/react-query";
import { ArrowRightIcon, SparklesIcon } from "lucide-react";
import Link from "next/link";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useTimezone } from "@/hooks/ui";
import { getSeasonalReviewYear } from "@/lib/year-in-review/banner";
import { trpc } from "@/trpc/client";

/** Seasonal dashboard banner pointing to the relevant Year in Review (1 December to 15 January only). */
const ReviewBanner = (): React.ReactElement | null => {
  const timezone = useTimezone();
  const year = getSeasonalReviewYear({ now: new Date(), timezone });
  // Out of season there is nothing to show, so skip the query entirely.
  const { data } = trpc.yearInReview.getEligibleYears.useQuery(year === null ? skipToken : undefined);

  // A pending or failed query just hides the banner: it is a nudge, not core dashboard content.
  if (year === null || !data || !data.years.includes(year)) return null;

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
