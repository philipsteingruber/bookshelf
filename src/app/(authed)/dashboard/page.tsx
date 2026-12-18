"use client";

import { RedirectToSignIn, useAuth } from "@clerk/nextjs";
import { formatInTimeZone } from "date-fns-tz";
import { BookOpenIcon, CalendarIcon, FlameIcon, TrendingUpIcon } from "lucide-react";

import BookCard from "@/components/books/book-card";
import DashboardCharts from "@/components/dashboard/dashboard-charts";
import type { DashboardCardProps } from "@/components/dashboard/dashboard-card";
import DashboardCard from "@/components/dashboard/dashboard-card";
import ReadingGoalCard from "@/components/dashboard/reading-goal-card";
import ReadingProgressCard from "@/components/dashboard/reading-progress-card";
import SetGoalDialog from "@/components/dashboard/set-goal-dialog";
import StatusCategoryHeader from "@/components/dashboard/status-category-header";
import ErrorState from "@/components/error-state";
import PageHeader from "@/components/layout/page-header";
import LoadingState from "@/components/loading-state";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import ReviewBanner from "@/components/year-in-review/review-banner";
import { useDashBoardData } from "@/hooks/book/use-dashboard-data";
import { useShowPrivateBooks } from "@/hooks/book/use-show-private-books";
import { useReadingGoals, useReadingStats } from "@/hooks/reading";
import { useBreakPoint, useDialogState, useTimezone } from "@/hooks/ui";
import {
  getDashboardMaxReadingBooksCount,
  getDashboardMaxReadNextBooksCount,
  getDashboardRecentlyReadBooksCount,
} from "@/lib/reading";
import { serializeLibraryUrl } from "@/lib/schemas";

const Page = (): React.ReactElement => {
  const { showPrivateBooks, setShowPrivateBooks } = useShowPrivateBooks();
  const {
    readingBooksCount,
    readingBooks,
    isPending,
    isError,
    error,
    readNextBooks,
    readNextBooksCount,
    recentlyReadBooks,
  } = useDashBoardData({ includePrivate: showPrivateBooks });

  const { pagesToday, pagesYesterday, avgPagesPerDay, avgPagesPerWeek, pagesThisWeek, pagesLastWeek } = useReadingStats(
    { includePrivate: showPrivateBooks },
  );

  const {
    currentGoal,
    booksReadThisYear,
    progressPercentage,
    isOnTrack,
    expectedAtThisPoint,
    paceMessage,
    pageCountThreshold,
    setGoal,
    isSettingGoal,
    setThreshold,
    isSettingThreshold,
  } = useReadingGoals({ includePrivate: showPrivateBooks });

  const breakPoint = useBreakPoint();
  // Lists are sized by the books returned, not the counts: the counts always leave out Private Books,
  // so they can be smaller than the lists when Private Books are shown.
  const readingBooksToShowCount = Math.min(getDashboardMaxReadingBooksCount(breakPoint), readingBooks.length);
  const readingBooksToShow = readingBooks.slice(0, readingBooksToShowCount);

  const readNextBooksToShowCount = Math.min(getDashboardMaxReadNextBooksCount(breakPoint), readNextBooks.length);
  const readNextBooksToShow = readNextBooks.slice(0, readNextBooksToShowCount);

  const recentlyReadBooksToShowCount = Math.min(
    getDashboardRecentlyReadBooksCount(breakPoint),
    recentlyReadBooks.length,
  );
  const recentlyReadBooksToShow = recentlyReadBooks.slice(0, recentlyReadBooksToShowCount);

  const { isOpen: isReadingGoalDialogOpen, setIsOpen: setIsReadingGoalDialogOpen } = useDialogState();

  const timezone = useTimezone();

  const { isSignedIn } = useAuth();

  if (!isSignedIn) {
    return <RedirectToSignIn />;
  }

  const dashBoardCardData: DashboardCardProps[] = [
    {
      header: "Currently reading",
      value: readingBooksCount,
      footer: "Active books",
      icon: BookOpenIcon,
    },
    {
      header: "Pages today",
      value: pagesToday,
      footer: `${pagesYesterday} pages read yesterday`,
      icon: TrendingUpIcon,
    },
    {
      header: "Avg. pages/day",
      value: avgPagesPerDay,
      footer: `${avgPagesPerWeek} per week`,
      icon: FlameIcon,
    },
    {
      header: "Pages this week",
      value: pagesThisWeek,
      footer: `${pagesLastWeek} pages last week`,
      icon: CalendarIcon,
    },
  ];

  if (isPending) {
    return <LoadingState />;
  }

  if (isError) {
    return (
      <ErrorState code={error?.data?.code} message={error?.message} linkText="Return to dashboard" href="/dashboard" />
    );
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        actions={
          <>
            <Label htmlFor="show-private-books" className="text-muted-foreground text-sm font-normal">
              Show private books
            </Label>
            <Switch id="show-private-books" checked={showPrivateBooks} onCheckedChange={setShowPrivateBooks} />
          </>
        }
      />
      <div className="flex h-full w-full flex-col p-4 pl-4 md:pl-8">
        <ReviewBanner />
        {readingBooksToShowCount > 0 && (
          <div className="mb-4 flex w-full flex-1 flex-col items-center gap-y-2 md:items-start xl:h-full xl:w-4/5">
            <StatusCategoryHeader
              text="Currently reading"
              count={readingBooksCount}
              visibleCount={readingBooksToShowCount}
              href={serializeLibraryUrl("/books", { status: "READING" })}
            />
            <div className="flex h-full flex-wrap justify-center gap-4 lg:justify-start xl:flex-nowrap xl:justify-start xl:gap-x-4 xl:overflow-x-auto">
              {readingBooksToShow.map((book) =>
                breakPoint === "sm" ? (
                  <BookCard book={book} key={book.id} showStatusButton={false} className="w-64" />
                ) : (
                  <ReadingProgressCard
                    book={book}
                    key={book.id}
                    className="w-full min-w-[240px] md:w-[450px] md:max-w-[500px] xl:h-full"
                  />
                ),
              )}
            </div>
          </div>
        )}
        <div className="mb-4 flex w-full flex-col items-center gap-y-4 md:items-start md:gap-x-8 md:pr-4 xl:flex-row">
          {readNextBooksToShowCount > 0 && (
            <div className="flex w-full flex-1 flex-col items-center gap-y-2 md:w-3/5 md:items-start">
              <StatusCategoryHeader
                text="Up next"
                count={readNextBooksCount}
                visibleCount={readNextBooksToShowCount}
                href={serializeLibraryUrl("/books", { status: "READ_NEXT" })}
              />
              <div className="flex flex-wrap justify-center gap-4 md:flex-nowrap md:justify-start md:gap-x-4">
                {readNextBooksToShow.map((book) => (
                  <BookCard book={book} key={book.id} className="w-64" showStatusButton={false} preload />
                ))}
              </div>
            </div>
          )}
          {recentlyReadBooksToShowCount > 0 && (
            <div className="mb-8 flex w-full flex-col items-center gap-y-2 md:w-2/5 md:items-start">
              <StatusCategoryHeader
                text="Recently finished"
                count={recentlyReadBooks.length}
                visibleCount={recentlyReadBooksToShowCount}
                href={serializeLibraryUrl("/books", { status: "READ", sort: "RECENTLY_FINISHED" })}
              />
              <div className="flex h-full w-full flex-wrap justify-center gap-4 md:flex-nowrap md:justify-start md:gap-x-4">
                {recentlyReadBooksToShow.map((book) => {
                  return (
                    <Tooltip key={book.id}>
                      <TooltipTrigger asChild>
                        <div>
                          <BookCard book={book} showStatusButton={false} className="w-64 rounded-md" />
                        </div>
                      </TooltipTrigger>
                      <TooltipContent>{`Finished on ${book.finishedAt ? formatInTimeZone(book.finishedAt, timezone, "PP") : ""}`}</TooltipContent>
                    </Tooltip>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        {showPrivateBooks && <p className="text-muted-foreground mb-2 text-sm">Includes private books</p>}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:flex xl:gap-x-4">
          <ReadingGoalCard
            currentCount={booksReadThisYear}
            goal={currentGoal}
            isOnTrack={isOnTrack}
            threshold={pageCountThreshold}
            setThreshold={setThreshold}
            isSettingThreshold={isSettingThreshold}
            onEditClick={() => setIsReadingGoalDialogOpen(true)}
            paceMessage={paceMessage}
            progressPercentage={progressPercentage}
            expectedAtThisPoint={expectedAtThisPoint}
          />
          <SetGoalDialog
            open={isReadingGoalDialogOpen}
            onOpenChange={setIsReadingGoalDialogOpen}
            currentGoal={currentGoal}
            onSave={setGoal}
            isSaving={isSettingGoal}
          />
          {dashBoardCardData.map((item) => (
            <DashboardCard {...item} key={item.header} />
          ))}
        </div>
        <div className="mt-4 md:pr-4">
          <DashboardCharts includePrivate={showPrivateBooks} onSetGoal={() => setIsReadingGoalDialogOpen(true)} />
        </div>
      </div>
    </>
  );
};

export default Page;
