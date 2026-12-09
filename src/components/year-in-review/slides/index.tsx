import type { YearInReview } from "@/lib/year-in-review/year-in-review";

import BooksFinishedSlide from "./books-finished-slide";
import BusiestMonthSlide from "./busiest-month-slide";
import HighestRatedSlide from "./highest-rated-slide";
import IntroSlide from "./intro-slide";
import PagesReadSlide from "./pages-read-slide";

export interface StorySlide {
  key: string;
  /** Returns the slide, or null when its stat is absent so the Story skips it. */
  render: (review: YearInReview) => React.ReactNode | null;
}

/**
 * The Story's slides, in order: the one place slides are registered. To add a slide, add an entry
 * that renders it from its stat and returns null when that stat is absent, e.g.
 * `{ key: "foo", render: ({ stats }) => (stats.foo ? <FooSlide stat={stats.foo} /> : null) }`.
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
    key: "highest-rated",
    render: ({ stats, isInProgress }) =>
      stats.highestRated ? <HighestRatedSlide stat={stats.highestRated} isInProgress={isInProgress} /> : null,
  },
  {
    key: "busiest-month",
    render: ({ stats, year }) =>
      stats.busiestMonth ? <BusiestMonthSlide stat={stats.busiestMonth} year={year} /> : null,
  },
];
