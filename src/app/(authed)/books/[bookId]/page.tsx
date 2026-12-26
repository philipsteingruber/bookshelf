"use client";

import { use, useState } from "react";

import { RedirectToSignIn, useAuth } from "@clerk/nextjs";
import type { TRPCError } from "@trpc/server";
import { PenIcon } from "lucide-react";
import { toast } from "sonner";

import BookDetailsCover from "@/components/books/book-details/book-details-cover";
import BookDetailsHeader from "@/components/books/book-details/book-details-header";
import BookGenres from "@/components/books/book-genres";
import BookPrivacyControl from "@/components/books/book-details/book-privacy-control";
import BookProgressBar from "@/components/books/book-details/book-progress-bar";
import BookSummary from "@/components/books/book-details/book-summary";
import { ReadingProgressEstimateCard } from "@/components/books/book-details/reading-progress-estimate-card";
import ReadingProgressHistoryGraph from "@/components/books/book-details/reading-progress-history-graph";
import ReadingProgressHistory from "@/components/books/book-details/reading-progress-history-table";
import ReadingStatusDialog from "@/components/books/book-details/reading-status-dialog";
import RestartBookDialog from "@/components/books/book-details/restart-book-dialog";
import UpdateReadingProgressCard from "@/components/books/book-details/update-reading-progress-card";
import PrivateBadge from "@/components/books/private-badge";
import ErrorState from "@/components/error-state";
import LoadingState from "@/components/loading-state";
import { StarRating } from "@/components/ui/star-rating";
import { useBook } from "@/hooks/book";
import { useReadingHistory } from "@/hooks/reading";
import { useTimezone } from "@/hooks/ui";
import { formatSeriesIndex } from "@/lib/book";
import { aggregateByDay, calculateAveragePace, calculateTrendline, estimateCompletion } from "@/lib/reading";
import type { ChartDataPoint } from "@/lib/types";
import { trpc } from "@/trpc/client";

const Page = ({ params }: { params: Promise<{ bookId: string }> }): React.ReactElement => {
  const { bookId } = use(params);
  const { book, isPending, isForbidden, isNotFound, error, isReading } = useBook(bookId);
  const { result: readingHistory, attemptProgress } = useReadingHistory(parseInt(bookId));
  const timezone = useTimezone();

  // Calculate chart data and estimates
  // Estimates and the graph read the current attempt's logged progress only (since the latest Restart, ADR 0006):
  // a marker is no reading, and an earlier attempt's progress isn't the reading going on now
  const aggregatedData = aggregateByDay(attemptProgress, timezone);
  const chartData: ChartDataPoint[] = aggregatedData.map((entry) => ({
    date: entry.createdAt,
    displayDate: "", // Not needed for calculation
    progress: entry.progress,
    progressSinceLast: entry.progressSinceLast,
    comments: entry.comments,
    fullDate: "",
    originalEntry: entry,
  }));

  const { slope } = calculateTrendline(chartData);
  const { estimatedDate, daysRemaining } = estimateCompletion(
    book?.progress ?? 0,
    slope,
    aggregatedData[aggregatedData.length - 1]?.createdAt ?? new Date(),
  );

  const { isSignedIn, isLoaded } = useAuth();

  const averagePace = calculateAveragePace(attemptProgress);

  // undefined = user hasn't interacted yet; falls back to book.rating when displaying.
  // This avoids a stale-init bug: useState(book?.rating) would be null during the
  // loading phase and never re-initialize once book data arrives.
  const [ratingOverride, setRatingOverride] = useState<number | null | undefined>(undefined);
  const localRating = ratingOverride !== undefined ? ratingOverride : (book?.rating ?? null);

  const trpcUtils = trpc.useUtils();
  const { mutate: updateRating } = trpc.book.updateRating.useMutation({
    onSuccess: () => {
      toast.success("Rating saved");
      trpcUtils.book.getBook.invalidate(parseInt(bookId));
    },
    onError: () => {
      toast.error("Failed to save rating");
      setRatingOverride(undefined); // revert: display falls back to book.rating
    },
  });

  const handleRatingChange = (newRating: number | null): void => {
    if (newRating === (book?.rating ?? null)) return;
    setRatingOverride(newRating);
    updateRating({ bookId: parseInt(bookId), rating: newRating });
  };

  // Show loading state until Clerk has loaded - ensures server/client render the same thing
  if (!isLoaded || isPending) {
    return <LoadingState />;
  }

  if (!isSignedIn) {
    return <RedirectToSignIn />;
  }
  if (isForbidden || isNotFound) {
    const err = error as TRPCError;
    return <ErrorState code={err.code} />;
  }
  if (isNotFound || !book) {
    return <ErrorState code="NOT_FOUND" />;
  }

  const showHistory =
    book.status !== "READ_NEXT" && book.status !== "TO_READ" && (isReading || readingHistory.length > 0);

  return (
    <div className="mx-auto w-full max-w-7xl pb-8">
      <BookDetailsHeader book={book} />
      <div className="flex w-full flex-col gap-6 px-4 pt-2 md:px-8">
        <div className="w-full">
          <div className="flex w-full flex-col items-center gap-6 lg:flex-row lg:items-start lg:gap-8">
            <div className="flex shrink-0 flex-col gap-y-4">
              <BookDetailsCover book={book} />
              <ReadingStatusDialog book={book} />
              <RestartBookDialog book={book} />
              <BookPrivacyControl book={book} />
            </div>
            <div className="flex w-full min-w-0 flex-1 flex-col gap-y-4">
              <div>
                {book.series?.name && book.seriesIndex && (
                  <p className="font-serif text-sm font-light italic">{`${book.series.name} #${formatSeriesIndex(book.seriesIndex)}`}</p>
                )}
                {book.privacy.isPrivate && <PrivateBadge />}
                <BookGenres genres={book.genres} className="mt-2" />
              </div>
              <div className="text-primary flex items-center gap-x-4">
                <div className="group flex cursor-pointer items-center gap-x-1 text-sm font-semibold">
                  <span className="group-hover:underline">
                    {book.pageCount ? `${book.pageCount} pages` : "Pages not set"}
                  </span>
                  <PenIcon className="size-3" />
                </div>
                <span className="text-secondary align-middle">•</span>
                {book.publishedYear ? (
                  <span className="text-sm">
                    Published <span className="text-sm font-semibold">{book.publishedYear}</span>
                  </span>
                ) : (
                  <span className="text-sm font-semibold">Unknown publishing year</span>
                )}
                {(book.status === "READ" || book.status === "DNF") && (
                  <>
                    <span className="text-secondary align-middle">•</span>
                    <StarRating value={localRating} onChange={handleRatingChange} />
                  </>
                )}
              </div>
              {isReading && <BookProgressBar progress={book.progress} pageCount={book.pageCount} />}
              {isReading && <UpdateReadingProgressCard book={book} />}
              {showHistory && (
                <div className="grid w-full gap-4 xl:grid-cols-[minmax(0,1fr)_15rem]">
                  <ReadingProgressHistoryGraph
                    readingHistory={attemptProgress}
                    className="hidden md:flex"
                    timezone={timezone}
                  />
                  <ReadingProgressEstimateCard
                    currentProgress={book.progress}
                    estimatedDate={estimatedDate}
                    daysRemaining={daysRemaining}
                    slope={slope}
                    pageCount={book.pageCount}
                    averagePace={averagePace}
                  />
                </div>
              )}
              {book.summary && <BookSummary summary={book.summary} isCollapsible={isReading} />}
            </div>
          </div>
        </div>
        {showHistory && (
          <ReadingProgressHistory readingProgressHistory={readingHistory} book={book} timezone={timezone} />
        )}
      </div>
    </div>
  );
};

export default Page;
