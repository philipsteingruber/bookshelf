import type { YearInReview } from "@/lib/year-in-review/year-in-review";

import { LIST_SLIDE_DURATION_MS } from "../playback";

import AbandonedSlide from "./abandoned-slide";
import BookLengthSlide from "./book-length-slide";
import BooksFinishedSlide from "./books-finished-slide";
import BusiestMonthSlide from "./busiest-month-slide";
import HighestRatedSlide from "./highest-rated-slide";
import IntroSlide from "./intro-slide";
import LongestStreakSlide from "./longest-streak-slide";
import ReadingCalendarSlide from "./reading-calendar-slide";
import SeriesSlide from "./series-slide";
import SummaryCardSlide from "./summary-card-slide";
import TopAuthorsSlide from "./top-authors-slide";
import TopGenresSlide from "./top-genres-slide";
import PagesReadSlide from "./pages-read-slide";

export interface StorySlide {
  key: string;
  /**
   * How long the slide stays up while the Story plays, in milliseconds. Leave it out for a single-number slide
   * (it gets `DEFAULT_SLIDE_DURATION_MS`); a slide that lists books or names sets `LIST_SLIDE_DURATION_MS`.
   */
  duration?: number;
  /** Returns the slide, or null when its stat is absent so the Story skips it. */
  render: (review: YearInReview) => React.ReactNode | null;
}

/**
 * The Story's slides, in order: the one place slides are registered. To add a slide, add an entry
 * that renders it from its stat and returns null when that stat is absent, e.g.
 * `{ key: "foo", render: ({ stats }) => (stats.foo ? <FooSlide stat={stats.foo} /> : null) }`,
 * plus a `duration` if it shows a list.
 */
export const storySlides: StorySlide[] = [
  {
    key: "intro",
    render: ({ year, isInProgress }) => <IntroSlide year={year} isInProgress={isInProgress} />,
  },
  {
    key: "books-finished",
    render: ({ stats, isInProgress }) => <BooksFinishedSlide stat={stats.booksFinished} isInProgress={isInProgress} />,
  },
  {
    key: "pages-read",
    render: ({ stats, isInProgress }) => <PagesReadSlide stat={stats.pagesRead} isInProgress={isInProgress} />,
  },
  {
    key: "book-length",
    duration: LIST_SLIDE_DURATION_MS,
    render: ({ stats }) => (stats.bookLength ? <BookLengthSlide stat={stats.bookLength} /> : null),
  },
  {
    key: "top-authors",
    duration: LIST_SLIDE_DURATION_MS,
    render: ({ stats }) => (stats.topAuthors ? <TopAuthorsSlide stat={stats.topAuthors} /> : null),
  },
  {
    key: "top-genres",
    duration: LIST_SLIDE_DURATION_MS,
    render: ({ stats }) => (stats.topGenres ? <TopGenresSlide stat={stats.topGenres} /> : null),
  },
  {
    key: "series",
    duration: LIST_SLIDE_DURATION_MS,
    render: ({ stats }) => (stats.series ? <SeriesSlide stat={stats.series} /> : null),
  },
  {
    key: "highest-rated",
    duration: LIST_SLIDE_DURATION_MS,
    render: ({ stats, isInProgress }) =>
      stats.highestRated ? <HighestRatedSlide stat={stats.highestRated} isInProgress={isInProgress} /> : null,
  },
  {
    key: "busiest-month",
    render: ({ stats, year }) =>
      stats.busiestMonth ? <BusiestMonthSlide stat={stats.busiestMonth} year={year} /> : null,
  },
  {
    key: "longest-streak",
    render: ({ stats, isInProgress }) =>
      stats.longestStreak ? <LongestStreakSlide stat={stats.longestStreak} isInProgress={isInProgress} /> : null,
  },
  {
    key: "reading-calendar",
    render: ({ stats, year, isInProgress }) =>
      stats.readingCalendar ? (
        <ReadingCalendarSlide stat={stats.readingCalendar} year={year} isInProgress={isInProgress} />
      ) : null,
  },
  {
    // Always shown, even at zero; keep it last before the Summary Card.
    key: "abandoned",
    render: ({ stats, isInProgress }) => <AbandonedSlide stat={stats.abandoned} isInProgress={isInProgress} />,
  },
  {
    // Always the last slide: the year condensed into one shareable image. Playback stops here, so it has no duration.
    key: "summary-card",
    render: ({ year }) => <SummaryCardSlide year={year} />,
  },
];
