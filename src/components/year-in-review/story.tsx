"use client";

import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel";
import type { YearInReview } from "@/lib/year-in-review/year-in-review";

import BookLengthSlide from "./slides/book-length-slide";
import AbandonedSlide from "./slides/abandoned-slide";
import BooksFinishedSlide from "./slides/books-finished-slide";
import BusiestMonthSlide from "./slides/busiest-month-slide";
import HighestRatedSlide from "./slides/highest-rated-slide";
import IntroSlide from "./slides/intro-slide";
import LongestStreakSlide from "./slides/longest-streak-slide";
import PagesReadSlide from "./slides/pages-read-slide";
import SummaryCardSlide from "./slides/summary-card-slide";
import TopAuthorsSlide from "./slides/top-authors-slide";

interface StorySlide {
  key: string;
  /** Returns the slide, or null when its stat is absent so the Story skips it. */
  render: (review: YearInReview) => React.ReactNode | null;
}

/**
 * The Story's slides, in order. To add a slide, append an entry that renders it from its stat
 * and returns null when that stat is absent (e.g. `({ stats }) => stats.foo ? <FooSlide stat={stats.foo} /> : null`).
 */
const storySlides: StorySlide[] = [
  { key: "intro", render: ({ year, isInProgress }) => <IntroSlide year={year} isInProgress={isInProgress} /> },
  {
    key: "books-finished",
    render: ({ stats, isInProgress }) => <BooksFinishedSlide stat={stats.booksFinished} isInProgress={isInProgress} />,
  },
  {
    key: "pages-read",
    render: ({ stats, isInProgress }) =>
      stats.pagesRead ? <PagesReadSlide stat={stats.pagesRead} isInProgress={isInProgress} /> : null,
  },
  { key: "book-length", render: ({ stats }) => (stats.bookLength ? <BookLengthSlide stat={stats.bookLength} /> : null) },
  { key: "top-authors", render: ({ stats }) => (stats.topAuthors ? <TopAuthorsSlide stat={stats.topAuthors} /> : null) },
  {
    key: "highest-rated",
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
  // Always shown, even at zero; keep it after the other stat slides and before the Summary Card.
  {
    key: "abandoned",
    render: ({ stats, isInProgress }) => <AbandonedSlide stat={stats.abandoned} isInProgress={isInProgress} />,
  },
  // Always last: the Story ends on the Summary Card.
  { key: "summary-card", render: ({ year }) => <SummaryCardSlide year={year} /> },
];

interface StoryProps {
  review: YearInReview;
}

const Story = ({ review }: StoryProps): React.ReactElement => {
  const slides = storySlides
    .map(({ key, render }) => ({ key, content: render(review) }))
    .filter((slide) => slide.content != null);

  return (
    <Carousel
      opts={{ loop: false }}
      className="w-full focus-visible:outline-none"
      aria-label={`Year in Review ${review.year}`}
      tabIndex={0}
    >
      <CarouselContent>
        {slides.map((slide, index) => (
          <CarouselItem key={slide.key} aria-label={`Slide ${index + 1} of ${slides.length}`}>
            {slide.content}
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious className="hidden sm:inline-flex" />
      <CarouselNext className="hidden sm:inline-flex" />
    </Carousel>
  );
};

export default Story;
