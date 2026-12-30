"use client";

import { use, useState } from "react";

import { RedirectToSignIn, useAuth } from "@clerk/nextjs";
import type { TRPCError } from "@trpc/server";
import { toast } from "sonner";

import BookDetailsCover from "@/components/book-details/book-details-cover";
import BookDetailsHeader from "@/components/book-details/book-details-header";
import BookPrivacyControl from "@/components/book-details/book-privacy-control";
import BookProgressBar from "@/components/book-details/book-progress-bar";
import BookSummary from "@/components/book-details/book-summary";
import { ReadingProgressEstimateCard } from "@/components/book-details/reading-progress-estimate-card";
import ReadingProgressHistoryGraph from "@/components/book-details/reading-progress-history-graph";
import ReadingProgressHistoryTable from "@/components/book-details/reading-progress-history-table";
import RestartBookDialog from "@/components/book-details/restart-book-dialog";
import SteamLevelBadge from "@/components/book-details/steam-level-badge";
import BookGenres from "@/components/shared/book-genres";
import ErrorState from "@/components/shared/error-state";
import LoadingState from "@/components/shared/loading-state";
import PrivateBadge from "@/components/shared/private-badge";
import ProgressForm from "@/components/shared/progress-form";
import ReadingStatusDialog from "@/components/shared/reading-status-dialog";
import { Card, CardContent } from "@/components/ui/card";
import { StarRating } from "@/components/ui/star-rating";
import { useBook } from "@/hooks/book";
import { useReadingHistory } from "@/hooks/reading";
import { useTimezone } from "@/hooks/ui";
import { formatSeriesIndex } from "@/lib/book";
import { calculateAveragePace } from "@/lib/reading";
import { trpc } from "@/trpc/client";

const BookDetailsPage = ({ params }: { params: Promise<{ bookId: string }> }): React.ReactElement => {
  const { bookId } = use(params);
  const { book, isPending, isForbidden, isNotFound, error, isReading } = useBook(bookId);
  const { result: readingHistory, attemptProgress } = useReadingHistory(parseInt(bookId));
  const timezone = useTimezone();

  // The pace and the graph read the current attempt's logged progress only (since the latest Restart, ADR 0006):
  // a marker is no reading, and an earlier attempt's progress isn't the reading going on now
  const averagePace = calculateAveragePace(attemptProgress, timezone);

  const { isSignedIn, isLoaded } = useAuth();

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
                <SteamLevelBadge level={book.steamLevel} className="mt-2" />
              </div>
              <div className="text-primary flex items-center gap-x-4">
                <span className="text-sm font-semibold">
                  {book.pageCount ? `${book.pageCount} pages` : "Pages not set"}
                </span>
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
              {isReading && (
                <Card className="bg-card/40 w-full rounded-md py-4">
                  <CardContent>
                    <ProgressForm book={book} />
                  </CardContent>
                </Card>
              )}
              {showHistory && (
                <div className="grid w-full gap-4 xl:grid-cols-[minmax(0,1fr)_15rem]">
                  <ReadingProgressHistoryGraph
                    readingHistory={attemptProgress}
                    currentProgress={book.progress}
                    averagePace={averagePace}
                    className="hidden md:flex"
                    timezone={timezone}
                  />
                  <ReadingProgressEstimateCard
                    currentProgress={book.progress}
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
          <ReadingProgressHistoryTable readingProgressHistory={readingHistory} book={book} timezone={timezone} />
        )}
      </div>
    </div>
  );
};

export default BookDetailsPage;
